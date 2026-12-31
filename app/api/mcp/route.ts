import { createClient } from "@supabase/supabase-js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { KEY, URL_ } from "@/lib/supabase";
import { combine, type Role } from "@/lib/access";
import { farmServer, type Person } from "@/lib/farm-tools";
export const maxDuration = 60;
const refuse = (req: Request, text: string, status = 401) => Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: text } }, { status, headers: status === 401 ? { "WWW-Authenticate": `Bearer resource_metadata="${new URL(req.url).origin}/.well-known/oauth-protected-resource/api/mcp"` } : {} });
/** MCP server: every request carries the person's own sign-in, so the database rules apply to the assistant too */
export async function POST(req: Request) {
  const token = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]; if (!token) return refuse(req, "Sign in to the farm first.");
  const db = createClient(URL_, KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } }), { data: { user } } = await db.auth.getUser(token); if (!user) return refuse(req, "The sign-in has expired.");
  // only sign-ins made for an assistant: the database limits those, and an ordinary one would not be limited
  let claims: { client_id?: string } = {}; try { claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()); } catch {} if (!claims.client_id) return refuse(req, "Connect through the farm's sign-in page.");
  const { data: p } = await db.from("profiles").select("id,full_name,role,active,role_ids").eq("id", user.id).maybeSingle(), { data: role } = await db.rpc("my_role"); if (!p?.active || !role) return refuse(req, "AI access is off for this account. The owner can turn it on under Settings.", 403);
  const me: Person = p; if (p.role !== "owner") Object.assign(me, combine(((await db.from("roles").select("base,allow").in("id", p.role_ids)).data ?? []) as Role[]));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true }), server = farmServer(db, me); await server.connect(transport);
  return transport.handleRequest(req);
}
const only = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export { only as GET, only as DELETE };
