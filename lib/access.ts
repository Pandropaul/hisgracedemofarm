import { FORMS_FOR, PAGES } from "./forms.ts";
import { ENTRIES, PRODUCTS } from "./bulk.ts";
type Person = { role: string; allow?: string[] | null };
export type Role = { id: string; name: string; base: "staff" | "storekeeper" | "manager"; allow: string[] };
const boss = (m: Person) => m.role === "owner" || m.role === "manager";
/** a custom role opens only what the owner ticked; built-in roles keep their fixed lists. The database enforces the same. */
export const canForm = (m: Person, form: string): boolean => form === PRODUCTS ? m.role === "owner" : m.allow ? m.allow.includes(form === ENTRIES ? "Entries" : form) : boss(m) || (form === ENTRIES ? m.role === "staff" : form === "Document" ? m.role === "staff" : !!FORMS_FOR[m.role]?.includes(form));
/** Entries, Approvals, Audit, Dashboard, Reports */
export const can = (m: Person, what: string) => m.role === "owner" || (m.allow ? m.allow.includes(what) : what === "Entries" ? m.role !== "storekeeper" : what !== "Reports" && m.role === "manager");
const STAFF = ["Entries", "Tasks & harvest", "Poultry", "Livestock & plants", "Documents", "Animal health", "Stock & transfers", "Weather", "Password"], STORE = ["Stock & transfers", "Tasks & harvest", "Customers & registers", "Weather", "Password"], OWNER = ["Prices", "Users", "Settings", "Trash"];
export function canTab(m: Person, tab: string): boolean {
  if (m.role === "owner") return true;
  if (OWNER.includes(tab)) return false;
  if (tab === "Import & export") return m.role === "manager";
  if (m.allow) return PAGES[tab] ? Object.keys(PAGES[tab]).some(f => m.allow!.includes(f)) : tab === "Documents" ? m.allow.includes("Document") : ["Entries", "Approvals", "Audit", "Dashboard", "Reports"].includes(tab) ? m.allow.includes(tab) : true;
  return m.role === "manager" ? tab !== "Reports" : (m.role === "storekeeper" ? STORE : STAFF).includes(tab);
}
/** the tick list, grouped by menu; [stored name, words shown] */
export const TICKS: [string, [string, string][]][] = [["Money and office", [["Entries", "Income and expenses"], ["Document", "Receipts and invoices"], ["Dashboard", "Dashboard"], ["Reports", "Reports"], ["Approvals", "Approve corrections and stock requests"], ["Audit", "Audit trail"]]], ...Object.entries(PAGES).map(([p, f]): [string, [string, string][]] => [p, Object.keys(f).map(x => [x, x])])];
export const MANAGER_ONLY = ["Dashboard", "Reports", "Approvals", "Audit"];
export const BASES = { staff: "Only the records they enter themselves", storekeeper: "Their own records, plus all stock, and they issue approved requests", manager: "Everyone's records in the things ticked below" } as const;
export const ROLE_NAMES: Record<string, string> = { owner: "Owner", manager: "Manager", storekeeper: "Storekeeper", staff: "Attendant" };
