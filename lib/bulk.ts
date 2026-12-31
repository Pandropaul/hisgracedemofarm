/** One set of rules for "Add many", Excel import and the AI assistant. The database checks everything again. */
import { CROP_DEPTS, EXPENSE_CATS, INCOME_CATS, lists, METHODS, named, needed, NO_BATCH, NO_PLOT, PAGES, visible, type Field } from "./forms.ts";
import { netPay, today } from "./calc.ts";
export const ENTRIES = "Money entries", PRODUCTS = "Products";
export type Col = Field & { label: string };
export type Row = Record<string, string>;
type Thing = { id: number; name: string };
export type Ctx = { depts: Thing[]; products: (Thing & { unit: string; unit_price: number; department_id: number; active?: boolean })[] };
const UGX = /^(Cost|Cost per bird|Unit cost|Amount|Basic pay|Allowances|Deductions|Invoiced|Paid|Original amount|Repaid|Budget|Salvage value|Monthly salary|Value per unit)$/;
const col = (name: string, label: string, type: Field["type"], required = false, options?: string, strict = false): Col => ({ name, label, type, required, options, strict });
const MONEY: Col[] = [col("entry_date", "Date", "date", true), col("kind", "Type", "text", true, "kind", true), col("item", "Product or item", "text", true, "entryitem"), col("quantity", "Quantity", "number", true), col("unit_price", "Unit price (UGX)", "number"),
  col("dept", "Department", "text", false, "dept", true), col("category", "Category", "text", false, "entrycat"), col("payment_method", "Payment method", "text", false, "method"), col("batch", "Poultry batch", "text", false, "batchcode"), col("birds", "Birds sold", "number"), col("block", "Plot", "text", false, "block"), col("notes", "Notes", "text")];
const GOODS: Col[] = [col("name", "Product name", "text", true), col("unit", "Unit", "text", true, "unit"), col("unit_price", "Selling price (UGX)", "number", true), col("dept", "Department", "text", true, "dept", true), col("category", "Category", "text"), col("cost_price", "Cost price (UGX)", "number"), col("code", "Product code", "text"), col("description", "Description", "text")];
/** every form, in the order they must be saved so that batches exist before what happens to them */
export const ORDER = [PRODUCTS, "Supplier", "Poultry house", "Plot", "Staff register", "Asset register", "Customers & debts", "Broiler batch", "Animal register", "Stock in", "Harvest plan", "Livestock movement", "Birth record", "Batch activity", "Health record", "Vaccination & deworming", "Production record", "Crop production", "Plant register", "Tree nursery record", "Crop processing", "Internal transfer", "Stock out", "Stock request", "Litter transfer", "Maintenance", "Salaries & wages", "Liability", "Budget", "Task", ENTRIES];
export const pageOf = (form: string) => Object.keys(PAGES).find(p => PAGES[p][form]) ?? "";
export const title = (form: string) => named(form);
export function columns(form: string): Col[] {
  if (form === ENTRIES) return MONEY; if (form === PRODUCTS) return GOODS;
  return (PAGES[pageOf(form)]?.[form] ?? []).map(f => ({ ...f, label: named(f.name).replace(/ \(today or later\)/, "") + (UGX.test(f.name) ? " (UGX)" : "") }));
}
/** choices that never change; other lists (batches, tags, stock) are checked by the database */
export const fixed = (form: string, c: Col, ctx: Ctx): string[] => !c.strict ? [] : c.options === "dept" ? ctx.depts.map(d => d.name) : c.options === "kind" ? ["Income", "Expense"] : lists(c.options ?? "");
export const starting = (form: string): Row => form === ENTRIES ? { entry_date: today(), kind: "Income", quantity: "1", payment_method: "Cash" } : form === PRODUCTS ? {} :
  Object.fromEntries(columns(form).filter(c => c.required && (c.type === "date" && !/Due|Expected/i.test(c.name) || c.name === "Status")).map(c => [c.name, c.type === "date" ? today() : form === "Task" ? "To do" : "Active"]));
export const isBlank = (form: string, v: Row) => { const s = starting(form); return !Object.entries(v).some(([k, x]) => x?.trim() && x.trim() !== s[k]); };
export const shows = (form: string, c: Col, v: Row) => form === ENTRIES ? (c.name === "birds" ? v.kind !== "Expense" : true) : form === PRODUCTS || visible(form, c, v);
/** 2026-12-31, 31/12/2026, 31-12-26 or 31 Dec 2026 */
export function readDate(x: string): string | null {
  const s = x.trim(), pad = (n: string | number) => String(n).padStart(2, "0"), M = "janfebmaraprmayjunjulaugsepoctnovdec"; let y = "", m = "", d = "", g;
  if ((g = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s))) [, y, m, d] = g; else if ((g = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s))) [, d, m, y] = g;
  else if ((g = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{2}|\d{4})$/i.exec(s))) { const i = M.indexOf(g[2].toLowerCase()); if (i < 0 || i % 3) return null; d = g[1]; m = String(i / 3 + 1); y = g[3]; } else return null;
  if (y.length === 2) y = "20" + y; const out = `${y}-${pad(m)}-${pad(d)}`, t = new Date(out + "T00:00:00Z"); return !isNaN(+t) && t.toISOString().slice(0, 10) === out ? out : null;
}
export const readNumber = (x: string) => { const s = x.replace(/^(ugx|ush)\.?\s*/i, "").replace(/[,\s]/g, ""); return /^-?\d*\.?\d+$/.test(s) ? Number(s) : null; };
export type Checked = { row?: Record<string, unknown>; errors: Record<string, string> };
/** turns typed cells into a row the database accepts, or says which cells are wrong */
export function check(form: string, typed: Row, ctx: Ctx): Checked {
  const errors: Record<string, string> = {}, cols = columns(form), v: Row = {}, out: Record<string, string | number> = {}, low = (x: string) => x.trim().toLowerCase();
  if (!cols.length) return { errors: { form: `There is no form called ${form}` } };
  for (const c of cols) { let x = (typed[c.name] ?? "").trim(); const list = fixed(form, c, ctx);
    if (c.name === "Stage" && x && !list.includes(x)) x = "";
    if (x && list.length) { const hit = list.find(o => low(o) === low(x)); if (hit) x = hit; else errors[c.name] = `Choose one of: ${list.slice(0, 8).join(", ")}${list.length > 8 ? "…" : ""}`; }
    v[c.name] = x; }
  for (const c of cols) { if (!shows(form, c, v)) { delete errors[c.name]; continue; } let x: string | number = v[c.name];
    if (!x) { if (form === ENTRIES || form === PRODUCTS ? c.required : needed(form, c, v)) errors[c.name] = `${c.label} is required`; continue; }
    if (errors[c.name]) continue;
    if (c.type === "date") { const d = readDate(x); if (!d) { errors[c.name] = "Write the date as 2026-12-31"; continue; } x = d; }
    if (c.type === "number") { const n = readNumber(x); if (n == null) { errors[c.name] = "Enter a number"; continue; } if (n < 0) { errors[c.name] = "Cannot be below zero"; continue; } x = n; }
    if (c.name === "Month" && !/^\d{4}-\d\d$/.test(x as string)) { const d = readDate(`${x}`); if (!d) { errors[c.name] = "Write the month as 2026-12"; continue; } x = d.slice(0, 7); }
    out[c.name] = x; }
  if (form === ENTRIES) return entry(out, errors, ctx);
  if (form === PRODUCTS) { if (ctx.products.some(p => low(p.name) === low(String(out.name ?? "")))) errors.name = "This product already exists"; if (!errors.unit_price && !(Number(out.unit_price) > 0)) errors.unit_price = "Enter a price above zero";
    return Object.keys(errors).length ? { errors } : { errors, row: { name: out.name, unit: out.unit, unit_price: out.unit_price, department_id: ctx.depts.find(d => d.name === out.dept)!.id, category: out.category ?? null, cost_price: out.cost_price ?? null, code: out.code ?? null, description: out.description ?? null } }; }
  if (out.Batch === NO_BATCH) { delete out.Batch; out.Shared = "Yes"; } if (out.Block === NO_PLOT) { delete out.Block; out.Shared = "Yes"; }
  if (form === "Salaries & wages") out["Net pay"] = netPay(out);
  return Object.keys(errors).length ? { errors } : { errors, row: { form, data: out } };
}
function entry(o: Record<string, string | number>, errors: Record<string, string>, ctx: Ctx): Checked {
  const income = o.kind !== "Expense", p = income ? ctx.products.find(x => x.name.toLowerCase() === String(o.item ?? "").toLowerCase() && x.active !== false) : undefined, price = p ? Number(p.unit_price) : Number(o.unit_price ?? 0), qty = Number(o.quantity ?? 0);
  if (p && !price) errors.item = `The owner must set a price for ${p.name} first`; else if (!errors.unit_price && !(price > 0)) errors.unit_price = "Enter the unit price"; if (!errors.quantity && !(qty > 0)) errors.quantity = "Enter a quantity above zero";
  const dept = p ? ctx.depts.find(d => d.id === p.department_id) : ctx.depts.find(d => d.name === o.dept); if (!dept && !errors.dept) errors.dept = "Department is required";
  const category = o.category ?? (income ? "Sales" : ""); if (!category) errors.category = "Category is required";
  const batch = dept?.name === "Poultry" && o.batch && o.batch !== NO_BATCH ? o.batch : null, block = CROP_DEPTS.includes(dept?.name ?? "") && o.block && o.block !== NO_PLOT ? o.block : null;
  if (Object.keys(errors).length) return { errors };
  return { errors, row: { entry_date: o.entry_date, kind: income ? "income" : "expense", product_id: p?.id ?? null, department_id: dept!.id, quantity: qty, unit_price: price, amount: Math.round(price * qty), category, payment_method: o.payment_method ?? "Cash", description: p ? o.notes ?? "" : `${o.item}${o.notes ? " — " + o.notes : ""}`, batch, birds: batch && income ? Number(/^birds?$/i.test(p?.unit ?? "") ? qty : o.birds ?? 0) : null, block, overhead: !batch && !block } };
}
/** which cell a database message belongs to */
export const cellOf = (form: string, field: string) => form === ENTRIES ? ({ product_id: "item", department_id: "dept", amount: "unit_price" } as Row)[field] ?? field : field;
export const suggestions = (form: string, c: Col, v?: Row) => form !== ENTRIES ? [] : c.options === "entrycat" ? (v?.kind === "Expense" ? EXPENSE_CATS : v ? INCOME_CATS : [...INCOME_CATS, ...EXPENSE_CATS]) : c.options === "method" ? METHODS : [];
