import { createClient } from "@supabase/supabase-js";
import { KEY, URL_ } from "@/lib/supabase";
const fail = (error: string, status = 400) => Response.json({ error }, { status });
/** the signed-in owner, and a client with the secret key; or the reason to refuse */
async function owner(req: Request) {
  const auth = req.headers.get("authorization") ?? "", caller = createClient(URL_, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: { user } } = await caller.auth.getUser(auth.replace(/^Bearer /, "")); if (!user) return fail("Please sign in again.", 401);
  // an AI assistant's sign-in never manages accounts
  try { if (JSON.parse(Buffer.from(auth.split(".")[1], "base64url").toString()).client_id) return fail("Do this in the app.", 403); } catch { return fail("Please sign in again.", 401); }
  const { data: me } = await caller.from("profiles").select("role,active").eq("id", user.id).single(); if (me?.role !== "owner" || !me.active) return fail("Only the owner can manage logins.", 403);
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!secret) return fail("Add SUPABASE_SERVICE_ROLE_KEY in Vercel (Settings, Environment Variables), then redeploy.", 500);
  return { user, caller, admin: createClient(URL_, secret, { auth: { persistSession: false } }) };
}
/** the owner sets a new password for someone who forgot theirs */
export async function PATCH(req: Request) {
  const who = await owner(req); if (who instanceof Response) return who; const { id, password } = await req.json();
  if (typeof password !== "string" || password.length < 8) return fail("Use 8 or more characters.");
  const { data: p } = await who.caller.from("profiles").select("full_name").eq("id", id).maybeSingle(); if (!p) return fail("User not found.", 404);
  const { error } = await who.admin.auth.admin.updateUserById(id, { password }); if (error) return fail(error.message);
  // the trail says who did it and for whom, never the password
  await who.admin.from("audit_log").insert({ user_id: who.user.id, action: "UPDATE", table_name: "passwords", record_id: id, new_data: { full_name: p.full_name } });
  return Response.json({ ok: true });
}
export async function POST(req: Request) {
  const who = await owner(req); if (who instanceof Response) return who; const { caller, admin } = who;
  const { full_name, email, password, role, job_title, role_ids } = await req.json();
  if (!full_name || !email || String(password).length < 8 || (role !== "owner" && !(Array.isArray(role_ids) && role_ids.length))) return fail("Fill in every field. Password needs 8 or more characters.");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return fail(error.message);
  // updated as the owner, so the audit trail shows who did it
  const { error: e2 } = await caller.from("profiles").update({ full_name, job_title: job_title || null, active: true, ...(role === "owner" ? { role } : { role_ids }) }).eq("id", data.user.id);
  return e2 ? fail(e2.message) : Response.json({ ok: true });
}
