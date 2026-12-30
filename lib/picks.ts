import { db } from "./supabase";
export type Picks = Record<string, string[]>;
/** names already on the farm: stock items, employees, customers, assets, tags, batches */
export async function loadPicks(): Promise<Picks> {
  const { data } = await db.rpc("pick_lists");
  if (data) localStorage.setItem("picks", JSON.stringify(data));
  return (data as Picks) ?? JSON.parse(localStorage.getItem("picks") || "{}");
}
