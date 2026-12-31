import { batches, lots, days, inPeriod, n, of, stock, type Rec, type Tx } from "./calc.ts";
export type Forecast = { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[]; precipitation_sum: number[] };
export type Sky = "sun" | "cloud" | "rain" | "storm";
export const sky = (code: number): Sky => code >= 95 ? "storm" : code >= 51 ? "rain" : code >= 2 ? "cloud" : "sun";
export const skyName = { sun: "Sunny", cloud: "Cloudy", rain: "Rain", storm: "Thunderstorms" };
const MONTHS = "January,February,March,April,May,June,July,August,September,October,November,December".split(",");
export type Place = { name: string; lat: number; lon: number; rain?: number[] };
export const HOME: Place = { name: "Nsasa, Wakiso", lat: 0.397, lon: 32.69 };
/** places to pick without searching */
export const PLACES: Place[] = [HOME, ...("Kampala 0.35 32.58,Wakiso 0.40 32.46,Mukono 0.35 32.76,Entebbe 0.05 32.46,Luweero 0.85 32.47,Jinja 0.42 33.20,Masaka -0.33 31.73,Mubende 0.56 31.40,Mbarara -0.61 30.65,Kabale -1.25 29.99,Kasese 0.18 30.08,Fort Portal 0.67 30.28,Hoima 1.43 31.35,Masindi 1.67 31.72,Mbale 1.08 34.18,Tororo 0.69 34.18,Kapchorwa 1.40 34.45,Soroti 1.71 33.61,Lira 2.25 32.90,Gulu 2.77 32.30,Kitgum 3.28 32.89,Arua 3.02 30.91,Moroto 2.53 34.67".split(",").map(x => { const p = x.split(" "), lon = +p.pop()!, lat = +p.pop()!; return { name: p.join(" "), lat, lon }; }))];
/** which months are wet: from the place's own rainfall, or the usual Ugandan pattern when that is not known */
export function wetMonths(p: Place = HOME): boolean[] {
  if (p.rain?.length === 12) { const mean = p.rain.reduce((a, b) => a + b, 0) / 12; return p.rain.map(r => r >= Math.max(40, mean)); }
  const wet = p.lat >= 2 ? [4, 5, 6, 7, 8, 9, 10] : [3, 4, 5, 9, 10, 11];
  return Array.from({ length: 12 }, (_, i) => wet.includes(i + 1));
}
type Phase = [string, Sky, string[]];
const PHASES: Record<"begin" | "main" | "easing" | "dryStart" | "dry" | "soon", Phase> = {
  soon: ["Dry, rains approaching", "cloud", ["Clear and plough fields ready for planting", "Buy seed and fertiliser early", "Clean drainage channels and repair animal house roofs"]],
  begin: ["Rains begin", "rain", ["Plant maize and beans once the rains settle", "Transplant coffee, bananas, fruit and tree seedlings", "Vaccinate poultry and keep the litter dry"]],
  main: ["Main rains", "rain", ["Weed and top-dress crops", "Scout for pests such as fall armyworm", "Control ticks and check animals for foot rot"]],
  easing: ["Rains easing", "rain", ["Finish weeding and check crops for disease", "Fill water tanks before the dry months", "Get drying space and storage sacks ready"]],
  dryStart: ["Dry season begins", "sun", ["Harvest and sun-dry maize, beans and coffee", "Cut fodder and make silage or hay", "Mulch bananas and coffee to hold moisture"]],
  dry: ["Dry season", "sun", ["Irrigate the garden and nursery", "Check that animals and birds have enough water", "Repair buildings, fences and water tanks"]]
};
export const season = (month: number, count = 3, place: Place = HOME) => { const wet = wetMonths(place); return Array.from({ length: count }, (_, i) => {
  const m = (month - 1 + i) % 12, before = wet[(m + 11) % 12], after = wet[(m + 1) % 12];
  const p = PHASES[wet[m] ? (!before ? "begin" : !after ? "easing" : "main") : after ? "soon" : before ? "dryStart" : "dry"];
  return { month: MONTHS[m], name: p[0], sky: p[1], jobs: p[2], rain: place.rain?.[m] }; }); };
export type Tip = { icon: string; title: string; why: string; priority: "High" | "Medium" | "Low"; dept?: string; move?: { id: string; to: string } };
const outdoors = /spray|dry|harvest|fertili|top.?dress|mow|hay|silage|paint/i;
const nice = (d: string) => new Date(d + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
/** open tasks that need dry weather but fall on a wet day, with a better day when there is one */
export function taskTips(recs: Rec[], f: Forecast): Tip[] {
  const wet = (i: number) => f.precipitation_probability_max[i] >= 60 || f.precipitation_sum[i] >= 10;
  return recs.filter(r => r.form === "Task" && r.data.Status !== "Done" && outdoors.test(String(r.data.Title))).flatMap(r => {
    const at = f.time.indexOf(String(r.data["Due date"])); if (at < 0 || !wet(at)) return [];
    const to = f.time.find((_, i) => i !== at && i > 0 && !wet(i));
    return [{ icon: "📅", title: to ? `Move "${r.data.Title}" to ${nice(to)}` : `Wait to do "${r.data.Title}"`, why: `Rain is likely on ${nice(f.time[at])} (${f.precipitation_probability_max[at]}%).`, priority: "High" as const, move: to ? { id: r.id, to } : undefined }];
  });
}
export function weatherTips(f: Forecast): Tip[] {
  const wet = f.time.filter((_, i) => i < 3 && f.precipitation_probability_max[i] >= 60), dry = f.precipitation_probability_max.slice(0, 5).every(p => p < 40), cold = Math.min(...f.temperature_2m_min.slice(0, 3)) <= 13, hot = Math.max(...f.temperature_2m_max.slice(0, 3)) >= 31, heavy = f.precipitation_sum.slice(0, 3).some(x => x >= 20);
  return [
    ...(wet.length ? [{ icon: "🌧️", title: "Cover drying coffee and grain", why: `Rain is likely on ${wet.map(nice).join(", ")}. Delay spraying too.`, priority: "High" as const }] : []),
    ...(heavy ? [{ icon: "💧", title: "Open drainage channels", why: "20 mm or more of rain is forecast in one day.", priority: "Medium" as const }] : []),
    ...(dry ? [{ icon: "☀️", title: "Good days for sun-drying", why: "Low chance of rain for the next 5 days. Water the garden and nursery.", priority: "Medium" as const }] : []),
    ...(hot ? [{ icon: "🌡️", title: "Give birds extra water and air", why: "31°C or more is forecast.", priority: "High" as const, dept: "Poultry" }] : []),
    ...(cold ? [{ icon: "🧣", title: "Keep chicks and piglets warm at night", why: "13°C or less is forecast at night.", priority: "High" as const }] : [])
  ];
}
const VACCINES: [number, string][] = [[7, "Newcastle"], [14, "Gumboro"]];
/** usual ages for each feed; a warning, never a block */
export function feedWarning(bird: string, age: number, feed: string): string {
  const f = feed.toLowerCase(), layer = /layer/i.test(bird), r: [RegExp, number, number][] = layer ? [[/starter|chick/, 0, 60], [/grower/, 50, 130], [/layer/, 115, 9999], [/finisher/, 9999, 9999]] : /broiler/i.test(bird) ? [[/starter|chick/, 0, 21], [/grower/, 12, 30], [/finisher/, 20, 9999], [/layer/, 9999, 9999]] : [];
  const x = r.find(([k]) => k.test(f)); if (!x || (age >= x[1] && age <= x[2])) return "";
  return x[1] === 9999 ? `${feed} is not usually fed to ${bird.toLowerCase()}.` : `${feed} is usually fed from day ${x[1]}${x[2] === 9999 ? "" : ` to ${x[2]}`}, but these birds are ${age} days old.`;
}
/** Suggestions worked out from the farm's own records. */
export function farmTips(recs: Rec[], today: string, tx: Tx[] = []): Tip[] {
  const tips: Tip[] = [], live = new Map(batches(recs, tx, today).map(b => [b.code, b]));
  for (const b of of(recs, "Broiler batch")) { const x = live.get(String(b["Batch code"])), age = days(String(b["Date placed"]), today); if (!x?.alive) continue;
    if (/broiler/i.test(x.bird) && age >= 40) tips.push({ icon: "🐔", title: `Sell batch ${x.code}`, why: `${x.alive} birds are ${age} days old.`, priority: "High", dept: "Poultry" });
    if (/layer/i.test(x.bird) && age >= 119 && age <= 140) tips.push({ icon: "🥚", title: `Move batch ${x.code} to layers mash`, why: `The birds are ${age} days old and close to laying.`, priority: "Medium", dept: "Poultry" });
    if (x.mortality > 5) tips.push({ icon: "⚠️", title: `Check batch ${x.code} with a vet`, why: `${x.mortality.toFixed(1)}% of the birds have died.`, priority: "High", dept: "Poultry" }); }
  for (const a of of(recs, "Animal register")) { const due = String(a["Expected birth"] ?? ""), tag = String(a["Tag number"]); if (a.Pregnant !== "Yes" || !due || days(today, due) > 14 || of(recs, "Birth record").some(b => String(b["Mother tag"]).toLowerCase() === tag.toLowerCase() && days(String(b.Date), due) <= 45)) continue; tips.push({ icon: "🐄", title: `Prepare for ${tag} to give birth`, why: due < today ? `Was expected on ${due}.` : `Expected on ${due}.`, priority: "High" }); }
  for (const x of live.values()) { if (!x.alive) continue;
    for (const [age, name] of VACCINES) if (/broiler|layer|kuroiler/i.test(x.bird) && x.age > age + 2 && x.age < age + 21 && !of(recs, "Vaccination & deworming").some(v => String(v["Animal or batch"]).toLowerCase() === x.code.toLowerCase() && new RegExp(name, "i").test(String(v["Vaccine or drug"])))) tips.push({ icon: "💉", title: `Check ${name} vaccine for ${x.code}`, why: `Usually given around day ${age}; the birds are ${x.age} days old and none is recorded. Follow your vet's programme.`, priority: "High", dept: "Poultry" });
    const last = of(recs, "Batch activity").filter(a => String(a["Batch code"]).toLowerCase() === x.code.toLowerCase() && a["Feed type"]).sort((a, b) => String(b.Date).localeCompare(String(a.Date)))[0], w = last && feedWarning(x.bird, x.age, String(last["Feed type"])); if (w) tips.push({ icon: "🌾", title: `Check the feed for ${x.code}`, why: w, priority: "Medium", dept: "Poultry" }); }
  for (const i of of(recs, "Stock in")) { const e = String(i["Expiry date"] ?? ""); if (e && days(today, e) <= 30 && lots(recs, String(i.Item)).some(l => l.lot.toLowerCase() === String(i["Lot number"] ?? "").trim().toLowerCase())) tips.push({ icon: "⏳", title: `${i.Item}, lot ${i["Lot number"]}`, why: e < today ? `Expired on ${e}. Write it off.` : `Expires on ${e}. Use it first.`, priority: e < today ? "High" : "Medium" }); }
  const level: Record<string, number> = {}; for (const d of of(recs, "Stock in")) if (d["Reorder level"]) level[String(d.Item).trim().toLowerCase()] = n(d["Reorder level"]);
  for (const s of stock(recs)) { const l = level[s.item.toLowerCase()]; if (l != null ? s.qty <= l : s.bought > 0 && s.qty <= s.bought * 0.15) tips.push({ icon: "🌽", title: `Restock ${s.item}`, why: `${s.qty} ${s.unit} left.`, priority: s.qty <= 0 ? "High" : "Medium" }); }
  for (const h of of(recs, "Vaccination & deworming")) { const due = String(h["Next due"] ?? ""); if (due && days(today, due) <= 7 && !of(recs, "Vaccination & deworming").some(o => o["Animal or batch"] === h["Animal or batch"] && o["Vaccine or drug"] === h["Vaccine or drug"] && String(o.Date) > String(h.Date))) tips.push({ icon: "💉", title: `${h["Vaccine or drug"]} for ${h["Animal or batch"]}`, why: due < today ? `Was due on ${due}.` : `Due on ${due}.`, priority: due < today ? "High" : "Medium" }); }
  for (const c of of(recs, "Customers & debts")) { const left = n(c.Invoiced) - n(c.Paid); if (left > 0 && c["Due date"] && String(c["Due date"]) < today) tips.push({ icon: "📞", title: `Follow up ${c["Buyer name"]}`, why: `UGX ${left.toLocaleString("en-US")} was due on ${c["Due date"]}.`, priority: "Medium" }); }
  for (const h of of(recs, "Harvest plan")) { const left = days(today, String(h["Expected harvest"])); if (!h["Harvested on"] && left <= 14) tips.push({ icon: "🌾", title: `Prepare to harvest ${h.Crop}`, why: left < 0 ? `${h.Field}: expected ${-left} days ago.` : `${h.Field}: ${left} days left.`, priority: left <= 3 ? "High" : "Medium" }); }
  const month = today.slice(0, 7); if (!of(recs, "Production record").some(d => inPeriod(String(d.Date), { from: month + "-01", to: month + "-31" }))) tips.push({ icon: "📝", title: "Record this month's production", why: "No eggs, milk or crops are recorded this month.", priority: "Low" });
  const rank = { High: 0, Medium: 1, Low: 2 }; return tips.sort((a, b) => rank[a.priority] - rank[b.priority]);
}
