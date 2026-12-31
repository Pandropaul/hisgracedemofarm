import { db, must } from "./supabase";
import { isBoss, type Me } from "@/components/ui";
/** asks for a saved log to be changed or removed; the owner's own requests take effect at once */
export async function askFix(me: Me, target: "records" | "transactions", id: string, reason: string, data?: Record<string, unknown>) {
  const c = await must(db.from("corrections").insert({ target, target_id: id, action: data ? "change" : "remove", new_data: data ?? null, reason }).select("id").single()) as { id: string };
  if (me.role !== "owner") return;
  try { await must(db.rpc("decide_correction", { request: c.id, approve: true })); }
  catch (e) { await db.rpc("decide_correction", { request: c.id, approve: false }); throw e; }
}
export const askedText = (me: Me) => me.role === "owner" ? "Corrected. The old values stay in the audit trail." : isBoss(me) ? "Sent. Another manager or the owner must approve it." : "Sent to a manager for approval.";
