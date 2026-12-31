import { URL_ } from "@/lib/supabase";
/** tells Claude where to sign in */
export function GET(req: Request) { const origin = new URL(req.url).origin; return Response.json({ resource: `${origin}/api/mcp`, authorization_servers: [`${URL_}/auth/v1`], bearer_methods_supported: ["header"], resource_name: "His Grace farm" }, { headers: { "Access-Control-Allow-Origin": "*" } }); }
