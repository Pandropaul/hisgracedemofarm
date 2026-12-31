import { check, columns, ENTRIES, ORDER, PRODUCTS, readDate, title, type Col, type Ctx, type Row } from "./bulk.ts";
import { named } from "./forms.ts";
import type { Rec, Tx } from "./calc.ts";
export type Sheet = { form: string; rows: Row[]; lists: (c: Col) => string[] };
export const ID = "Record ID", AUTO = "Added by the app", OTHER = "Other details";
const HEAD = { fontWeight: "bold", backgroundColor: "#14532d", textColor: "#ffffff" } as const;
/** adds dropdown choices to a sheet; each one points at a column of the Choices sheet */
const dropdowns = (put: typeof import("write-excel-file/utility").insertElementMarkupAccordingToOrderOfSiblings) => ({ files: { transform: { "xl/worksheets/sheet{id}.xml": { transform: (xml: string, o: { menus?: [string, string][] }) => !o.menus?.length ? xml :
  put(xml, "xl/worksheets/sheet{id}.xml", "worksheet", `<dataValidations count="${o.menus.length}">${o.menus.map(([col, from]) => `<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="${col}2:${col}2000"><formula1>${from}</formula1></dataValidation>`).join("")}</dataValidations>`) } } } });
const letter = (i: number): string => (i > 25 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
/** an Excel file with one sheet per form; with no rows it is a template */
export async function makeBook(sheets: Sheet[], extra: { sheet: string; data: string[][] }[] = []): Promise<Blob> {
  const { default: write } = await import("write-excel-file/browser"), { insertElementMarkupAccordingToOrderOfSiblings: put } = await import("write-excel-file/utility"), filled = sheets.some(s => s.rows.length);
  const menus: string[][] = [], at = (l: string[]) => { let i = menus.findIndex(m => m.join("\n") === l.join("\n")); if (i < 0) i = menus.push(l) - 1; return `Choices!$${letter(i)}$1:$${letter(i)}$${l.length}`; };
  const pages = sheets.map(s => { const cols = columns(s.form), more = filled ? [ID, AUTO, OTHER] : [];
    return { sheet: title(s.form).slice(0, 31), stickyRowsCount: 1, columns: [...cols, ...more].map(() => ({ width: 20 })), menus: cols.map((c, i) => [c, i] as const).flatMap(([c, i]): [string, string][] => { const l = s.lists(c); return l.length ? [[letter(i), at(l)]] : []; }),
      data: [[...cols.map(c => ({ value: c.label + (c.required ? " *" : ""), ...HEAD })), ...more.map(m => ({ value: m, ...HEAD }))], ...s.rows.map(r => [...cols, ...more].map(c => { const k = typeof c === "string" ? c : c.name, v = r[k] ?? ""; if (!v) return null; if (typeof c !== "string" && c.type === "number" && !isNaN(+v)) return { value: +v, type: Number };
        if (typeof c !== "string" && c.type === "date" && readDate(v)) return { value: new Date(v + "T00:00:00Z"), type: Date, format: "yyyy-mm-dd" }; return { value: v, type: String }; }))] }; });
  const help = [["How to use this file"], ["1. Each sheet is one form. Fill in only the sheets you need, one record on each row, under the headings."], ["2. Headings with * must be filled in. Do not rename the sheets or the headings."], ["3. Many boxes have a dropdown. Pick from it, or type a new choice where the form allows one."], ["4. Dates: 2026-12-31 or 31/12/2026. Numbers: digits only, no units."], ["5. In the app open Import & export, press Import a file, check the rows, then press Save."], ...(filled ? [["Rows with a Record ID already in the app are skipped, so importing this file again never saves anything twice."]] : [])];
  const longest = Math.max(1, ...menus.map(m => m.length)), choices = menus.length ? [{ sheet: "Choices", data: Array.from({ length: longest }, (_, i) => menus.map(m => m[i] == null ? null : { value: m[i], type: String })) }] : [];
  const book = [{ sheet: "Read me", columns: [{ width: 110 }], data: help.map((r, i) => r.map(value => ({ value, ...(i ? {} : { fontWeight: "bold" as const }) }))) }, ...pages, ...extra.map(e => ({ sheet: e.sheet, stickyRowsCount: 1, data: e.data.map((r, i) => r.map(value => ({ value, ...(i ? {} : HEAD) }))) })), ...choices];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (write as any)(book, { features: [dropdowns(put)] }).toBlob();
}
export function csv(text: string): string[][] {
  const sep = (text.split("\n")[0].match(/;/g)?.length ?? 0) > (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",", rows: string[][] = [[]]; let cell = "", quoted = false; const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; } else if (c === '"') quoted = true; else if (c === sep) { rows.at(-1)!.push(cell); cell = ""; } else if (c === "\n") { rows.at(-1)!.push(cell); cell = ""; rows.push([]); } else if (c !== "\r") cell += c; }
  rows.at(-1)!.push(cell); return rows;
}
const plain = (x: string) => x.toLowerCase().replace(/\(ugx\)|\*/g, "").replace(/\s+/g, " ").trim();
export type Loaded = { form: string; rows: Row[]; unknown: string[] };
/** matches sheets and headings to forms; `only` is the form a single plain sheet belongs to */
export function match(book: { sheet: string; data: unknown[][] }[], only?: string): { found: Loaded[]; ignored: string[] } {
  const found: Loaded[] = [], ignored: string[] = [], text = (v: unknown) => v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v).trim();
  for (const s of book) { if (["Read me", "Choices"].includes(s.sheet)) continue; const form = ORDER.find(f => plain(title(f).slice(0, 31)) === plain(s.sheet) || plain(f) === plain(s.sheet)) ?? (only && book.filter(b => !["Read me", "Choices"].includes(b.sheet)).length === 1 ? only : undefined);
    const top = s.data.findIndex(r => r.some(c => text(c))); if (!form) { if (top >= 0) ignored.push(s.sheet); continue; } if (top < 0) continue;
    const cols = columns(form), unknown: string[] = [], keys = s.data[top].map(h => { const p = plain(text(h)); if (!p) return ""; if (p === plain(ID)) return ID; if (p === plain(AUTO)) return AUTO; if (p === plain(OTHER)) return ""; const c = cols.find(x => plain(x.label) === p || plain(x.name) === p || plain(named(x.name)) === p); if (!c) unknown.push(text(h)); return c?.name ?? ""; });
    const rows = s.data.slice(top + 1).map(r => Object.fromEntries(keys.map((k, i) => [k, text(r[i])]).filter(([k, v]) => k && v))).filter(r => Object.keys(r).some(k => k !== ID && k !== AUTO)); found.push({ form, rows, unknown }); }
  return { found: found.sort((a, b) => ORDER.indexOf(a.form) - ORDER.indexOf(b.form)), ignored };
}
export async function readBook(file: File, only?: string) {
  if (/\.(csv|txt)$/i.test(file.name)) return match([{ sheet: file.name.replace(/\.\w+$/, ""), data: csv(await file.text()) }], only);
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Choose an Excel file (.xlsx) or a CSV file. For an old .xls file, open it and save it as .xlsx first.");
  const { default: read } = await import("read-excel-file/browser"); let book: { sheet: string; data: unknown[][] }[];
  try { book = await read(file) as unknown as typeof book; } catch { throw new Error("This file could not be read. Open it in Excel, save it as .xlsx, then try again."); }
  return match(book, only);
}
/** saved records as rows for a sheet */
export function toRows(form: string, recs: Rec[], tx: Tx[], ctx: Ctx): Row[] {
  if (form === ENTRIES) return tx.map(t => { const p = ctx.products.find(x => x.id === t.product_id), [item, ...rest] = (t.description ?? "").split(" — "), q = Number(t.quantity ?? 1); return { entry_date: t.entry_date, kind: t.kind === "income" ? "Income" : "Expense", item: p?.name ?? (item || t.category || ""), quantity: String(q), unit_price: String(t.unit_price ?? Number(t.amount) / q), dept: ctx.depts.find(d => d.id === t.department_id)?.name ?? "", category: t.category ?? "", payment_method: t.payment_method ?? "", batch: t.batch ?? "", birds: t.birds ? String(t.birds) : "", block: t.block ?? "", notes: p ? t.description ?? "" : rest.join(" — "), [ID]: t.id, [AUTO]: t.source_record ? "Yes" : "", [OTHER]: `Amount ${t.amount}, ${t.status ?? "approved"}` }; });
  if (form === PRODUCTS) return ctx.products.map(p => { const x = p as unknown as Record<string, unknown>; return { ...Object.fromEntries(columns(PRODUCTS).map(c => [c.name, String(x[c.name] ?? "")])), dept: ctx.depts.find(d => d.id === p.department_id)?.name ?? "" }; });
  const names = columns(form).map(c => c.name); return recs.filter(r => r.form === form).map(r => ({ ...Object.fromEntries(names.map(k => [k, String(r.data[k] ?? "")])), ...(r.data.Shared ? (r.data.Department === "Poultry" ? names.includes("Batch") && { Batch: "Not for one batch" } : names.includes("Block") && { Block: "Not for one plot" }) || {} : {}), [ID]: r.id, [AUTO]: r.data["Birth record"] || r.data["Litter transfer"] ? "Yes" : "", [OTHER]: Object.entries(r.data).filter(([k]) => !names.includes(k) && k !== "Birth record" && k !== "Litter transfer" && k !== "Request").map(([k, v]) => `${k}: ${v}`).join(", ") }));
}
export { check };
