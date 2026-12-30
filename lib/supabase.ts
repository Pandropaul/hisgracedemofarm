import { createClient } from "@supabase/supabase-js";
export const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://mtfksgheqhriljhdhnjq.supabase.co";
export const KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY || "sb_publishable_cZqyX02lDo6dXFJZj_n2Tg_TF9kA1RG";
export const db = createClient(URL_, KEY);
export async function must<R extends { data: unknown; error: { message: string } | null }>(p: PromiseLike<R>): Promise<R["data"]> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}
/** reads every row, 1000 at a time */
export async function all<T>(table: string, cols = "*", liveOnly = true): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    let q = db.from(table).select(cols) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (liveOnly) q = q.is("deleted_at", null);
    const rows = (await must(q.order("id").range(i, i + 999))) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
