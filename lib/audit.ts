/** Turns the audit trail into plain sentences. */
import { named } from "./forms.ts";
import { ugx } from "./calc.ts";
import { ROLE_NAMES } from "./access.ts";
type Obj = Record<string, unknown>;
export type Log = { id: number; at: string; user_id: string | null; action: string; table_name: string | null; old_data: Obj | null; new_data: Obj | null; via?: string | null };
export type Names = { people: Record<string, string>; depts: Record<string, string>; products: Record<string, string>; roles: Record<string, string> };
export type Change = [label: string, before: string, after: string];
export type Line = { id: number; at: string; who: string; text: string; area: string; via: string; changes: Change[]; tab?: string };
const LABEL: Record<string, string> = { entry_date: "Date", kind: "Type", product_id: "Product", department_id: "Department", quantity: "Quantity", unit_price: "Unit price", amount: "Amount", category: "Category", payment_method: "Payment method", description: "Details", batch: "Poultry batch", birds: "Birds", block: "Plot", status: "Status", full_name: "Name", job_title: "Job", role: "Access", role_ids: "Roles", active: "Can sign in", assigned: "Houses", name: "Name", unit: "Unit", cost_price: "Cost price", code: "Code", base: "Sees", allow: "Can open", reason: "Reason",
  phone: "Phone", email: "Email", address: "Address", tin: "TIN", footer: "Message on documents", logo: "Logo", background: "Background photo", location: "Farm location", idle: "Sign-out time (minutes)", ai: "AI assistant" };
const SKIP = /^(id|created_at|updated_at|updated_by|created_by|deleted_at|decided_by|decided_at|source_record|overhead|record_id|transaction_id|Updated|Entered as|Birth record|Litter transfer|Request|Lines|Shared|storage_path|uploaded_by|uploaded_at)$/, CASH = /^(amount|unit_price|cost_price|Cost|Cost per bird|Unit cost|Amount|Basic pay|Allowances|Deductions|Net pay|Invoiced|Paid|Original amount|Repaid|Budget|Salvage value|Monthly salary|Value per unit|Total)$/;
function word(k: string, v: unknown, N: Names): string {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return "blank";
  if (k === "department_id") return N.depts[String(v)] ?? "a department"; if (k === "product_id") return N.products[String(v)] ?? "a product"; if (k === "role_ids") return (v as string[]).map(x => N.roles[x] ?? "a deleted role").join(" and "); if (k === "role" || k === "base") return ROLE_NAMES[String(v)] ?? String(v);
  if (CASH.test(k)) return ugx(Number(v)); if (typeof v === "boolean") return v ? "Yes" : "No"; if (Array.isArray(v)) return v.map(x => named(String(x))).join(", "); if (typeof v === "object") return String((v as Obj).name ?? "changed"); return String(v);
}
export const entryName = (d: Obj, N: Names) => String((d.product_id && N.products[String(d.product_id)]) || String(d.description ?? "").split(" — ")[0] || d.category || "entry");
export function recordName(d: Obj): string {
  const id = ["Batch code", "Tag number", "Employee name", "Full name", "Buyer name", "Supplier name", "Lender or supplier", "House name", "Plot name", "Title", "Description", "Asset", "Item", "Product", "Animal tag or batch", "Animal or batch", "Mother tag", "Crop", "Plant", "Species", "Animal type", "Number", "Value", "Month"].map(k => d[k]).find(Boolean);
  const more = [d.Activity ?? d.Movement ?? d["Work done"], d.Quantity != null && id !== d.Quantity ? `${d.Quantity} ${d.Unit ?? ""}`.trim() : d.Birds != null ? `${d.Birds} bird${Number(d.Birds) === 1 ? "" : "s"}` : ""].filter(Boolean);
  return [id, ...more].filter(Boolean).join(", ");
}
function diff(o: Obj, n: Obj, N: Names): Change[] {
  const same = (a: unknown, b: unknown) => (a === "" ? null : a ?? null) === (b === "" ? null : b ?? null) || JSON.stringify(a) === JSON.stringify(b);
  return [...new Set([...Object.keys(o), ...Object.keys(n)])].filter(k => !SKIP.test(k) && !same(o[k], n[k])).map(k => [LABEL[k] ?? named(k), word(k, o[k], N), word(k, n[k], N)]);
}
const list = (c: Change[]) => c.slice(0, 3).map(([k, a, b]) => a === "blank" ? `${k} set to ${b}` : `${k} from ${a} to ${b}`).join("; ") + (c.length > 3 ? `; and ${c.length - 3} more` : "");
const filled = (n: Obj, N: Names) => diff({}, n, N).filter(c => c[2] !== "blank");
const an = (x: string) => (/^[aeiou]/i.test(x) ? "an " : "a ") + x;
/** what one row of the trail says; null when nothing a person would notice changed */
export function describe(x: Log, N: Names): Omit<Line, "id" | "at" | "who" | "via"> | null {
  const o = x.old_data ?? {}, n = x.new_data ?? {}, add = x.action === "INSERT", gone = !o.deleted_at && !!n.deleted_at && !add, back = !!o.deleted_at && !n.deleted_at && !add, t = (text: string, area: string, tab?: string, changes: Change[] = []) => ({ text, area, tab, changes });
  if (!x.table_name) return t({ "SIGN IN": "Signed in", "SIGN OUT": "Signed out", "TIMED OUT": "Was signed out after no activity" }[x.action] ?? x.action, "Sign-in");
  if (x.table_name === "records") { const form = named(String(n.form ?? "record")), d = (n.data ?? {}) as Obj, od = (o.data ?? {}) as Obj, name = recordName(d), called = `${form}${name ? `: ${name}` : ""}`;
    if (n.form === "List option") return add ? t(`Added "${d.Value}" to a dropdown list`, "Lists") : null;
    if (n.form === "Document") return t(`${add ? "Made" : gone ? "Deleted" : back ? "Restored" : "Changed"} ${String(d.Type ?? "document").toLowerCase()} ${d.Number ?? ""}${d.Customer ? ` for ${d.Customer}` : ""}`, "Documents", "Documents", add ? filled(d, N) : []);
    if (add) return t(`Added ${called}`, form, undefined, filled(d, N)); if (gone) return t(`Deleted ${called}`, form, undefined, filled(d, N)); if (back) return t(`Restored ${called}`, form);
    const c = diff(od, d, N); if (!c.length) return null;
    if (n.form === "Task" && c.length === 1 && c[0][0] === "Status") return t(`Marked task "${d.Title}" as ${d.Status}`, form); if (d.Stage !== od.Stage) return t(`Moved ${called} from ${od.Stage ?? "the start"} to ${d.Stage}`, form, undefined, c);
    if (n.form === "Stock request" && d.Status !== od.Status) return t(`${d.Status} the stock request for ${d.Quantity} of ${d.Item}`, form);
    return t(`Changed ${called}. ${list(c)}`, form, undefined, c); }
  if (x.table_name === "transactions") { const kind = String(n.kind ?? "income"), name = `${kind} of ${ugx(Number(n.amount))} for ${entryName(n, N)}`, waits = n.status === "pending", area = "Entries";
    if (add) return t(`Recorded ${name}${waits ? ", waiting for the owner to approve" : ""}`, area, waits ? "Approvals" : "Entries", filled(n, N)); if (gone) return t(`Deleted ${name}`, area, undefined, filled(n, N)); if (back) return t(`Restored ${name}`, area);
    const c = diff(o, n, N); if (!c.length) return null; if (c.length === 1 && n.status !== o.status && !waits) return t(`${n.status === "approved" ? "Approved" : "Rejected"} ${name}`, area, "Entries"); return t(`Changed ${name}. ${list(c)}`, area, "Entries", c); }
  if (x.table_name === "profiles") { const who = String(n.full_name ?? "a user"), every = diff(o, n, N), c = every.some(y => y[0] === "Roles") && n.role !== "owner" && o.role !== "owner" ? every.filter(y => y[0] !== "Access") : every, only = c.map(y => y[0]).join();
    if (add) return t(`Created an account for ${who}`, "Users", "Users"); if (!c.length) return null; if (only === "Can sign in") return t(`${n.active ? "Switched on" : "Switched off"} ${who}'s account`, "Users", "Users", c); return t(`Changed ${who}'s account. ${list(c)}`, "Users", "Users", c); }
  if (x.table_name === "passwords") return t(`Set a new password for ${n.full_name}`, "Users", "Users");
  if (x.table_name === "roles") return x.action === "DELETE" ? t(`Deleted the role ${o.name}`, "Users", "Users") : add ? t(`Created the role ${n.name}`, "Users", "Users", filled(n, N)) : t(`Changed the role ${n.name}`, "Users", "Users", diff(o, n, N));
  if (x.table_name === "products") { const c = diff(o, n, N); if (add) return t(`Added the product ${n.name} at ${ugx(Number(n.unit_price))}`, "Prices", "Prices", filled(n, N)); if (!c.length) return null; if (c.length === 1 && c[0][0] === "Unit price") return t(`Changed the price of ${n.name} from ${c[0][1]} to ${c[0][2]}`, "Prices", "Prices", c); return t(`Changed the product ${n.name}. ${list(c)}`, "Prices", "Prices", c); }
  if (x.table_name === "departments") return t(add ? `Added the department ${n.name}` : `Renamed the department ${o.name} to ${n.name}`, "Settings");
  if (x.table_name === "documents") return t(`Attached a file to ${n.transaction_id ? "a money entry" : "a farm record"}`, "Documents");
  if (x.table_name === "delete_requests") return add ? t(`Asked the owner to delete a money entry. Reason: ${n.reason}`, "Approvals", "Approvals") : n.status === o.status ? null : t(`${n.status === "approved" ? "Approved" : "Refused"} a request to delete a money entry`, "Approvals", "Approvals");
  if (x.table_name === "corrections") return add ? t(`Asked to ${n.action === "remove" ? "remove" : "correct"} ${n.target === "transactions" ? "a money entry" : "a farm record"}. Reason: ${n.reason}`, "Approvals", "Approvals") : n.status === o.status ? null : t(`${n.status === "approved" ? "Approved" : "Refused"} a ${n.action === "remove" ? "removal" : "correction"}. Reason given: ${n.reason}`, "Approvals", "Approvals");
  if (x.table_name === "trash") { const w = `${named(String(n.kind))}: ${n.label}`; return add ? t(`Moved ${w} to the Trash${Number(n.linked) ? ` with ${n.linked} related record${n.linked === 1 ? "" : "s"}` : ""}${n.reason ? `. Reason: ${n.reason}` : ""}`, "Trash", "Trash") : n.restored_at ? t(`Restored ${w} from the Trash`, "Trash", "Trash") : null; }
  if (x.table_name === "app_settings") { const c = diff(o, n, N); return t(c.length ? `Changed the farm settings: ${c.map(y => y[0]).join(", ")}` : "Changed the farm settings", "Settings", "Settings", c); }
  return t(`${add ? "Added" : "Changed"} ${an(x.table_name.replace(/_/g, " "))}`, "Other");
}
const WEIGHT: Record<string, number> = { trash: 9, corrections: 8, delete_requests: 7, records: 5, transactions: 4 };
/** one line for each thing a person did, with what the app did because of it listed underneath */
export function story(logs: Log[], N: Names): Line[] {
  const groups: Log[][] = []; for (const x of logs) { const g = groups.at(-1); if (g && x.table_name && g[0].table_name && g[0].at === x.at && g[0].user_id === x.user_id) g.push(x); else groups.push([x]); }
  return groups.flatMap(g => { const said = g.map(x => ({ x, d: describe(x, N) })).filter(y => y.d).sort((a, b) => (WEIGHT[b.x.table_name ?? ""] ?? 1) - (WEIGHT[a.x.table_name ?? ""] ?? 1) || a.x.id - b.x.id); if (!said.length) return [];
    // a record the app made for another one is never the headline
    const made = (r: Log) => { const d = (r.new_data?.data ?? {}) as Obj; return !!(d["Birth record"] || d["Litter transfer"]); }, bulk = said.filter(y => y.x.table_name === said[0].x.table_name && !made(y.x) && y.x.action === "INSERT"), top = said.find(y => !made(y.x)) ?? said[0], many = bulk.length > 1 && top.x.table_name !== "trash";
    return [{ id: top.x.id, at: top.x.at, who: N.people[top.x.user_id ?? ""] ?? "The system", via: top.x.via ?? "", area: top.d!.area, tab: top.d!.tab, text: many ? `${top.d!.text}, and ${bulk.length - 1} more at once` : top.d!.text, changes: [...top.d!.changes, ...said.filter(y => y !== top).map((y): Change => ["Also", "", y.d!.text])] }]; });
}
