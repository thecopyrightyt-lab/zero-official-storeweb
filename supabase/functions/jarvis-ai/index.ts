import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://zero-official-storeweb.vercel.app",
  "https://zero-official-storeweb-git-jarvis-security-aud-91d65b-zero-c44e.vercel.app",
]);
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
});

function reply(body: Record<string, unknown>, origin: string, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

// Best-effort per-isolate throttling. A persistent project-wide quota is still
// required before public launch because Edge Function instances do not share memory.
const recentRequests = new Map<string, number[]>();
function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (recentRequests.get(userId) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 12 || (recent.length > 0 && now - recent[recent.length - 1] < 2_000)) {
    recentRequests.set(userId, recent);
    return true;
  }
  recent.push(now);
  recentRequests.set(userId, recent);
  return false;
}

function extractText(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === "string") return payload.output_text.trim();
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as Record<string, unknown>).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (part && typeof part === "object") {
        const candidate = part as Record<string, unknown>;
        if (candidate.type === "output_text" && typeof candidate.text === "string") {
          return candidate.text.trim();
        }
      }
    }
  }
  return "";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (!ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, origin, 405);

  try {
    const openAiKey = Deno.env.get("OPENAI_API_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!openAiKey || !supabaseUrl || !anonKey) {
      console.error("JARVIS.AI configuration is incomplete");
      return reply({ error: "Support is not configured" }, origin, 503);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return reply({ error: "Authentication required" }, origin, 401);
    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) return reply({ error: "Please sign in to use JARVIS.AI" }, origin, 401);
    if (isRateLimited(user.id)) return reply({ error: "Please wait a moment before sending another message." }, origin, 429);

    const rawBody = await req.text();
    if (rawBody.length > 4_096) return reply({ error: "Message is too large" }, origin, 413);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return reply({ error: "Invalid request body" }, origin, 400);
    }
    const message = body?.message;
    if (typeof message !== "string" || message.trim().length < 1 || message.trim().length > 500) {
      return reply({ error: "Please send a message between 1 and 500 characters." }, origin, 400);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let upstream: Response;
    try {
      upstream = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${openAiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: Deno.env.get("JARVIS_MODEL") || "gpt-6.3-astra",
          instructions: [
            "You are JARVIS.AI, the customer-support assistant for ZERO Official Store, a gaming top-up preview store in India.",
            "Be concise, polite, practical, and use INR when discussing prices. Reply in the language the customer uses, including Hindi when appropriate.",
            "You only know the following verified facts: the store catalogue is a preview; packages appear only after supplier pricing is verified; payment checkout and supplier fulfilment are not currently enabled; ZERO FREE, PLUS and VIP are planned, but paid billing and loyalty rules are not active.",
            "Do not invent products, package quantities, prices, delivery times, supplier status, payment status, refunds, order status, account data, or membership entitlements.",
            "You cannot access customer accounts, orders, payments, game accounts, or private records. Never claim that you checked or changed an order. Direct order-specific cases to official ZERO support and ask only for a non-sensitive order reference if needed.",
            "Never ask for or accept passwords, one-time passwords, full card details, API keys, or game-account passwords. Warn customers not to share them.",
            "Do not claim a top-up is delivered or a payment succeeded. For payment disputes, advise the customer to retain the bank/payment reference and contact official support without paying again until checked.",
            "If uncertain, say so clearly and direct the customer to the store team. Do not provide legal, financial, or account-security guarantees.",
          ].join(" "),
          input: message.trim(),
          max_output_tokens: 220,
          store: false,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!upstream.ok) {
      console.error("OpenAI Responses API returned status", upstream.status);
      return reply({ error: "JARVIS.AI is temporarily unavailable" }, origin, 502);
    }
    const result = await upstream.json();
    const text = extractText(result);
    if (!text) {
      console.error("JARVIS.AI response contained no text");
      return reply({ error: "JARVIS.AI could not prepare a reply" }, origin, 502);
    }
    return reply({ reply: text }, origin);
  } catch (error) {
    console.error("JARVIS.AI request failed", error instanceof Error ? error.name : "UnknownError");
    return reply({ error: "JARVIS.AI is temporarily unavailable" }, origin, 500);
  }
});
