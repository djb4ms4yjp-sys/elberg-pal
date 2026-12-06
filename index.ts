import { createClient } from "npm:@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") {
    return json(405, { error: "Metoden understøttes ikke." });
  }

  const token = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return json(401, { error: "Log ind igen." });

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json(503, { error: "Adgangskodeskift er midlertidigt utilgængeligt." });

  try {
    const admin = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: session, error: sessionError } = await admin.auth.getUser(token);
    if (sessionError || !session.user) return json(401, { error: "Log ind igen." });
    const coachId = session.user.id;

    const { data: coach, error: coachError } = await admin.from("coaches")
      .select("user_id").eq("user_id", coachId).maybeSingle();
    if (coachError) throw coachError;
    if (!coach) return json(403, { error: "Handling kræver coachadgang." });

    const input = await request.json().catch(() => null);
    const workspaceId = input?.workspace_client_id;
    const password = input?.password;
    if (typeof workspaceId !== "string" || !workspaceId.trim() || workspaceId.length > 200) {
      return json(400, { error: "Vælg en gyldig klientprofil." });
    }
    if (typeof password !== "string" || [...password].length < 12 ||
      new TextEncoder().encode(password).length > 72 || !password.trim()) {
      return json(400, { error: "Brug mindst 12 tegn og højst 72 bytes." });
    }

    const { data: links, error: linkError } = await admin.from("client_portal")
      .select("client_id").eq("coach_id", coachId).eq("workspace_client_id", workspaceId).limit(2);
    if (linkError) throw linkError;
    if (!links?.length) return json(404, { error: "Klienten har ingen tilknyttet portaladgang." });
    if (links.length !== 1) return json(409, { error: "Profilen har flere tilknyttede logins." });

    const clientId = links[0].client_id;
    if (clientId === coachId) return json(403, { error: "En coachkonto kan ikke ændres her." });
    const { data: targetCoach, error: targetError } = await admin.from("coaches")
      .select("user_id").eq("user_id", clientId).maybeSingle();
    if (targetError) throw targetError;
    if (targetCoach) return json(403, { error: "En coachkonto kan ikke ændres her." });

    const { error } = await admin.auth.admin.updateUserById(clientId, { password });
    if (error) {
      if (error.status === 422 || error.status === 400) {
        return json(400, { error: "Adgangskoden blev afvist. Vælg en anden kode." });
      }
      throw error;
    }
    return json(200, { success: true });
  } catch {
    return json(500, { error: "Adgangskoden kunne ikke ændres. Prøv igen." });
  }
});
