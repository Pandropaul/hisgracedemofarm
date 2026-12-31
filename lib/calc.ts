export type Tx = { id: string; kind: "income" | "expense"; amount: number; entry_date: string; department_id: number | null; product_id: number | null; quantity: number | null; unit_price: number | null; category: string | null; payment_method: string | null; description: string | null; created_by: string; source_record: string | null; batch?: string | null; birds?: number | null; block?: string | null; overhead?: boolean; status?: "approved" | "pending" | "rejected" };
export type Rec = { id: string; form: string; data: Record<string, string | number>; created_at?: string };
export const n = (v: unknown) => Number(v) || 0;
export const ugx = (v: number) => "UGX " + Math.round(v).toLocaleString("en-US");
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Kampala" });
export const of = (recs: Rec[], form: string) => recs.filter(r => r.form === form).map(r => r.data);
/** money that moves cash but is not income or a running cost */
export const FINANCING = ["Capital introduced", "Loan received", "Loan repayment", "Owner drawings"];
export const INVESTING = ["Asset purchase", "Asset sale"];
export const counted = (t: Tx) => (t.status ?? "approved") === "approved";
export const trading = (t: Tx) => counted(t) && ![...FINANCING, ...INVESTING].includes(t.category ?? "");
export function totals(all: Tx[]) {
  const tx = all.filter(trading);
  const sum = (f: (t: Tx) => boolean) => tx.filter(f).reduce((a, t) => a + n(t.amount), 0);
  const income = sum(t => t.kind === "income"), expense = sum(t => t.kind === "expense");
  return { income, expense, profit: income - expense, sales: sum(t => t.kind === "income" && (t.product_id != null || t.category === "Sales")) };
}
/** months is 1, 3 or 12; month is "YYYY-MM" */
export function period(month: string, months: number) {
  const [y, m] = month.split("-").map(Number), first = Math.floor((m - 1) / months) * months + 1;
  const pad = (x: number) => String(x).padStart(2, "0");
  return { from: `${y}-${pad(first)}-01`, to: `${y}-${pad(first + months - 1)}-31` };
}
export const inPeriod = (date: string, p: { from: string; to: string }) => date >= p.from && date <= p.to;
/** Internal transfers count for departments only, never for whole-farm totals. */
export function departments(tx: Tx[], transfers: Rec["data"][], list: { id: number; name: string }[]) {
  return list.map(d => {
    const t = totals(tx.filter(x => x.department_id === d.id));
    let { income, expense } = t;
    for (const r of transfers) {
      const value = n(r.Quantity) * n(r["Unit cost"]), source = r.Crop === "Beans" ? "Beans Production" : "Maize Production";
      if (d.name === source) income += value;
      if (d.name === r["Receiving department"]) expense += value;
    }
    return { name: d.name, income, expense, profit: income - expense };
  });
}
export function stock(recs: Rec[]) {
  const m: Record<string, { item: string; unit: string; qty: number; bought: number; cost: number }> = {};
  for (const r of recs) {
    if (r.form !== "Stock in" && r.form !== "Stock out") continue;
    const key = String(r.data.Item).trim().toLowerCase();
    const s = (m[key] ??= { item: String(r.data.Item).trim(), unit: "", qty: 0, bought: 0, cost: 0 });
    const q = n(r.data.Quantity);
    if (r.form === "Stock in") { s.qty += q; s.bought += q; s.cost += n(r.data.Cost); s.unit ||= String(r.data.Unit ?? ""); } else s.qty -= q;
  }
  return Object.values(m).map(s => ({ ...s, value: s.bought ? (s.cost / s.bought) * s.qty : 0 }));
}
export function animals(recs: Rec[], tx: Tx[] = []) {
  const c: Record<string, number> = {};
  for (const d of of(recs, "Livestock movement")) {
    const k = String(d["Animal type"]);
    c[k] = (c[k] ?? 0) + (["Death", "Sale", "Transfer Out"].includes(String(d.Movement)) ? -1 : 1) * n(d.Quantity);
  }
  for (const b of batches(recs, tx)) if (b.alive) c[b.bird] = (c[b.bird] ?? 0) + b.alive;
  for (const d of of(recs, "Plant register")) c[String(d.Plant)] = (c[String(d.Plant)] ?? 0) + n(d.Quantity);
  return c;
}
/** Everything known about each poultry batch. Entries marked with a batch and stock issued to it count too. */
export function batches(recs: Rec[], tx: Tx[] = [], on = today()) {
  const price = Object.fromEntries(stockCost(recs)), same = (a: unknown, b: string) => String(a ?? "").trim().toLowerCase() === b.toLowerCase();
  return of(recs, "Broiler batch").map(b => {
    const code = String(b["Batch code"]), acts = of(recs, "Batch activity").filter(a => same(a["Batch code"], code)), own = tx.filter(t => counted(t) && !t.source_record && same(t.batch, code));
    const sum = (k: string, f: (a: string) => boolean) => acts.filter(a => f(String(a.Activity))).reduce((t, a) => t + n(a[k]), 0);
    const placed = n(b["Chicks placed"]), died = sum("Birds", a => a === "Death"), sold = sum("Birds", a => a === "Sale") + own.reduce((a, t) => a + n(t.birds), 0);
    const culled = sum("Birds", a => a === "Cull"), stage = String(b.Stage ?? "Active"), here = stage === "Planned" ? 0 : placed;
    const purchase = here * n(b["Cost per bird"]), issued = of(recs, "Stock out").filter(s => same(s.Batch, code)).reduce((a, s) => a + n(s.Quantity) * (price[String(s.Item).trim().toLowerCase()] ?? 0), 0);
    const other = sum("Amount", a => a !== "Sale") + own.filter(t => t.kind === "expense").reduce((a, t) => a + n(t.amount), 0);
    const cost = purchase + issued + other, sales = sum("Amount", a => a === "Sale") + own.filter(t => t.kind === "income").reduce((a, t) => a + n(t.amount), 0);
    const bird = String(b["Bird type"] ?? "Broilers"), age = b["Date placed"] ? days(String(b["Date placed"]), on) : 0;
    const alive = here - died - culled - sold, feedItems = new Set(of(recs, "Stock in").filter(i => i.Category === "Feed" && i.Unit === "kg").map(i => String(i.Item).trim().toLowerCase()));
    const logged = sum("Feed (kg)", a => a === "Feed"), feed = logged || of(recs, "Stock out").filter(x => same(x.Batch, code) && feedItems.has(String(x.Item).trim().toLowerCase())).reduce((a, x) => a + n(x.Quantity), 0);
    const weighed = acts.filter(a => n(a["Average weight (kg)"])).sort((x, y) => String(y.Date).localeCompare(String(x.Date)))[0], avg = n(weighed?.["Average weight (kg)"]);
    const sales_ = acts.filter(a => a.Activity === "Sale"), soldKg = sales_.reduce((a, x) => a + (n(x["Total weight (kg)"]) || n(x.Birds) * avg), 0) + own.reduce((a, t) => a + n(t.birds) * avg, 0);
    const kg = soldKg + alive * avg, ends = [...acts, ...of(recs, "Health record").filter(h => same(h["Animal tag or batch"], code)), ...of(recs, "Vaccination & deworming").filter(h => same(h["Animal or batch"], code))].filter(h => n(h["Withdrawal days"])).map(h => addDays(String(h.Date), n(h["Withdrawal days"]))).sort();
    return { code, bird, stage, age: stage === "Planned" ? 0 : age, placed, died, culled, sold, alive, purchase, issued, other, cost, sales, profit: sales - cost, mortality: placed ? (died / placed) * 100 : 0, costPerBird: here - died - culled > 0 ? cost / (here - died - culled) : 0, feed, kg, fcr: feed && kg ? feed / kg : 0, costPerKg: kg ? cost / kg : 0, withdrawal: ends.at(-1) ?? "" };
  });
}
function stockCost(recs: Rec[]): [string, number][] { return stock(recs).map(s => [s.item.toLowerCase(), s.bought ? s.cost / s.bought : 0]); }
/** straight-line depreciation */
export function assetValue(d: Rec["data"], on = today()) {
  const cost = n(d.Cost), salvage = Math.min(n(d["Salvage value"]), cost), life = n(d["Useful life (years)"]);
  if (!life || !d["Purchase date"]) return cost;
  const years = Math.max(0, (Date.parse(on) - Date.parse(String(d["Purchase date"]))) / 31557600000);
  return Math.round(cost - (cost - salvage) * Math.min(1, years / life));
}
export const netPay = (d: Rec["data"]) => n(d["Basic pay"]) + n(d.Allowances) - n(d.Deductions);
export const owed = (recs: Rec[]) => of(recs, "Customers & debts").reduce((a, d) => a + n(d.Invoiced) - n(d.Paid), 0);
export const liabilities = (recs: Rec[]) => of(recs, "Liability").reduce((a, d) => a + n(d["Original amount"]) - n(d.Repaid), 0);
export const cash = (tx: Tx[]) => tx.filter(t => counted(t) && !/^credit/i.test(t.payment_method ?? "")).reduce((a, t) => a + (t.kind === "income" ? 1 : -1) * n(t.amount), 0);
export function cashFlow(tx: Tx[], p: { from: string; to: string }) {
  const real = tx.filter(t => counted(t) && !/^credit/i.test(t.payment_method ?? ""));
  const now = real.filter(t => inPeriod(t.entry_date, p)), group = (f: (t: Tx) => boolean) => {
    const m: Record<string, number> = {};
    for (const t of now.filter(f)) { const k = t.category || (t.kind === "income" ? "Other income" : "Other costs"); m[k] = (m[k] ?? 0) + (t.kind === "income" ? 1 : -1) * n(t.amount); }
    return { lines: Object.entries(m).sort((a, b) => b[1] - a[1]), total: Object.values(m).reduce((a, b) => a + b, 0) };
  };
  const cat = (t: Tx) => t.category ?? "";
  const operating = group(trading), investing = group(t => INVESTING.includes(cat(t))), financing = group(t => FINANCING.includes(cat(t)));
  const opening = cash(tx.filter(t => t.entry_date < p.from));
  return { opening, operating, investing, financing, closing: opening + operating.total + investing.total + financing.total };
}
export function age(birth: unknown, on = today()) {
  if (!birth) return "";
  const b = String(birth), y = +on.slice(0, 4) - +b.slice(0, 4);
  return on.slice(5) < b.slice(5) ? y - 1 : y;
}
export const addDays = (d: string, k: number) => new Date(Date.parse(d) + k * 86400000).toISOString().slice(0, 10);
export const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
/** births and young for one animal: birth records plus anything from before it was registered */
export function breeding(recs: Rec[], animal: Rec["data"]) {
  const tag = String(animal["Tag number"]).trim().toLowerCase(), list = of(recs, "Birth record").filter(b => String(b["Mother tag"]).trim().toLowerCase() === tag).sort((a, b) => String(b.Date).localeCompare(String(a.Date)));
  const sum = (k: string) => list.reduce((a, b) => a + n(b[k]), 0), male = n(animal["Earlier young, male"]) + sum("Males"), female = n(animal["Earlier young, female"]) + sum("Females");
  const young = n(animal["Earlier young, male"]) + n(animal["Earlier young, female"]) + sum("Born alive");
  return { list, births: n(animal["Earlier births"]) + list.length, young, male, female, unknown: young - male - female, dead: sum("Born dead"), last: list[0]?.Date ?? animal["Last birth"] };
}
export const stageOf = (form: string, d: Rec["data"]) => String(d.Stage ?? (form === "Broiler batch" ? "Active" : d["Harvested on"] ? "Harvested" : "Planted"));
/** what is left of each lot of an item, first to expire first */
export function lots(recs: Rec[], item: string) {
  const m: Record<string, { lot: string; qty: number; expiry: string }> = {};
  for (const r of recs) { if ((r.form !== "Stock in" && r.form !== "Stock out") || String(r.data.Item).trim().toLowerCase() !== item.trim().toLowerCase()) continue;
    const lot = String(r.data["Lot number"] ?? "").trim(), x = (m[lot.toLowerCase()] ??= { lot, qty: 0, expiry: "" });
    if (r.form === "Stock in") { x.qty += n(r.data.Quantity); if (r.data["Expiry date"]) x.expiry = String(r.data["Expiry date"]); } else x.qty -= n(r.data.Quantity); }
  return Object.values(m).filter(x => x.qty > 0).sort((a, b) => (a.expiry || "9").localeCompare(b.expiry || "9"));
}
/** each plot, what is on it, and the money linked to it */
export function plots(recs: Rec[], tx: Tx[]) {
  const cycles = recs.filter(r => r.form === "Harvest plan"), names = [...new Set([...of(recs, "Plot").map(p => String(p["Plot name"])), ...cycles.map(c => String(c.data.Field))])], price = Object.fromEntries(stockCost(recs));
  return names.map(name => { const eq = (x: unknown) => String(x ?? "").trim().toLowerCase() === name.trim().toLowerCase(), live = cycles.filter(c => eq(c.data.Field) && stageOf(c.form, c.data) !== "Harvested"), own = tx.filter(t => trading(t) && eq(t.block));
    const cost = own.filter(t => t.kind === "expense").reduce((a, t) => a + n(t.amount), 0) + of(recs, "Stock out").filter(x => eq(x.Block)).reduce((a, x) => a + n(x.Quantity) * (price[String(x.Item).trim().toLowerCase()] ?? 0), 0), income = own.filter(t => t.kind === "income").reduce((a, t) => a + n(t.amount), 0);
    return { name, area: of(recs, "Plot").find(p => eq(p["Plot name"]))?.["Area (acres)"] ?? "", stage: live.length ? stageOf("Harvest plan", live[0].data) : "Fallow", crop: live.map(c => c.data.Crop).join(" + "), cost, income, profit: income - cost }; });
}
