import { db } from "./supabase";
const KEY = "last-active";
export const touch = () => localStorage.setItem(KEY, String(Date.now()));
/** milliseconds since anyone used the app in any tab of this browser */
export const idleFor = () => { const at = Number(localStorage.getItem(KEY)); return at ? Date.now() - at : 0; };
/** ends the session on this device only; still clears it when there is no internet */
export async function endSession(event: string) {
  if (navigator.onLine) await Promise.race([db.rpc("log_access", { event }).then(() => {}, () => {}), new Promise(r => setTimeout(r, 3000))]);
  await db.auth.signOut({ scope: "local" }).catch(() => {});
  for (const k of Object.keys(localStorage)) if (k.startsWith("sb-") || k === "me" || k === KEY) localStorage.removeItem(k);
}
