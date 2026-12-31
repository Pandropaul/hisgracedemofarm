import { createClient } from "@supabase/supabase-js";
export const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://mtfksgheqhriljhdhnjq.supabase.co";
export const KEY = process.env.NEXT_PUBLIC_SUPABASE_KEY || "sb_publishable_cZqyX02lDo6dXFJZj_n2Tg_TF9kA1RG";
/** the address as the page opened. The sign-in library wipes it within moments, so a password-reset link is read from here. */
export const arrived = typeof location === "undefined" ? "" : location.hash + location.search;
export const db = createClient(URL_, KEY);
/** an error from the database, with the message for each field that is wrong */
export class DataError extends Error { constructor(message: string, public fields: Record<string, string> = {}, public code = "") { super(message); } }
const plain = (e: { message: string; code?: string }) => /one_open_correction/.test(e.message) ? "A correction for this record is already waiting for approval." : /row-level security/.test(e.message) ? "Your account is not allowed to do that." : e.message;
export async function must<R extends { data: unknown; error: { message: string; details?: string | null; code?: string } | null }>(p: PromiseLike<R>): Promise<R["data"]> {
  const { data, error } = await p;
  if (error) { let f = {}; try { const x = JSON.parse(error.details ?? ""); if (x && typeof x === "object") f = x; } catch {} throw new DataError(plain(error), f, error.code); }
  return data;
}
/** saves a row that already carries its own id, so sending it again after a bad connection never saves it twice */
export async function insertOnce(table: string, row: { id: string } & Record<string, unknown>) {
  const { error } = await db.from(table).insert(row);
  if (error && !(error.code === "23505" && /_pkey/.test(error.message))) await must(Promise.resolve({ data: null, error }));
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
