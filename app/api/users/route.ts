import { createClient } from "@supabase/supabase-js";
import { KEY, URL_ } from "@/lib/supabase";
const fail = (error: string, status = 400) => Response.json({ error }, { status });
export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const caller = createClient(URL_, KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: { user } } = await caller.auth.getUser(auth.replace(/^Bearer /, ""));
  if (!user) return fail("Please sign in again.", 401);
  const { data: me } = await caller.from("profiles").select("role,active").eq("id", user.id).single();
  if (me?.role !== "owner" || !me.active) return fail("Only the owner can create logins.", 403);
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return fail("Add SUPABASE_SERVICE_ROLE_KEY in Vercel (Settings, Environment Variables), then redeploy.", 500);
  const { full_name, email, password, role, job_title, role_ids } = await req.json();
  if (!full_name || !email || String(password).length < 8 || (role !== "owner" && !(Array.isArray(role_ids) && role_ids.length))) return fail("Fill in every field. Password needs 8 or more characters.");
  const admin = createClient(URL_, secret, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return fail(error.message);
  // updated as the owner, so the audit trail shows who did it
  const { error: e2 } = await caller.from("profiles").update({ full_name, job_title: job_title || null, active: true, ...(role === "owner" ? { role } : { role_ids }) }).eq("id", data.user.id);
  return e2 ? fail(e2.message) : Response.json({ ok: true });
}
