/**
 * DPMB Chytač – Cloudflare Worker
 *
 * Endpoints:
 *   POST /analyze            – AI analýza fotografie
 *   GET  /public-sightings   – vyhledání veřejných spatření
 *   POST /public-sightings   – zveřejnění spatření hráčem
 *
 * Cloudflare variables/secrets:
 *   ALLOWED_ORIGIN = https://mikimus986.github.io
 *   OPENAI_API_KEY = Secret
 *   SUPABASE_URL = https://gxqgwyiluyfppapjjlhn.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY = Secret
 *   OPENAI_MODEL = gpt-4.1-mini (optional variable)
 */
const DEFAULT_MODEL = "gpt-4.1-mini";
const ALLOWED_TYPES = new Set(["Tramvaj", "Trolejbus", "Autobus"]);
const ALLOWED_AVATARS = new Set(["🚋", "🚎", "🚌", "🚍", "🚉", "🚦", "🚏", "🚲"]);
const ALLOWED_ACCESSORIES = new Set(["none", "cap", "uniform", "gold", "dp", "legend"]);

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN;
    const requestOrigin = request.headers.get("Origin") || "";
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin || "null",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };

    if (!allowedOrigin || requestOrigin !== allowedOrigin) {
      return json({ error: "Origin not allowed." }, 403, corsHeaders);
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);

    if (url.pathname === "/analyze") {
      if (request.method !== "POST") {
        return json({ error: "Použij POST." }, 405, corsHeaders);
      }
      return analyzeImage(request, env, corsHeaders);
    }

    if (url.pathname === "/public-sightings") {
      if (request.method === "GET") {
        return searchPublicSightings(url, env, corsHeaders);
      }
      if (request.method === "POST") {
        return createPublicSighting(request, env, corsHeaders);
      }
      return json({ error: "Použij GET nebo POST." }, 405, corsHeaders);
    }

    return json({ error: "Endpoint nenalezen." }, 404, corsHeaders);
  }
};

async function analyzeImage(request, env, corsHeaders) {
  if (!env.OPENAI_API_KEY) {
    return json({ error: "Na serveru chybí nastavení AI klíče." }, 500, corsHeaders);
  }

  try {
    const body = await request.json();
    const image = body.image;
    if (typeof image !== "string" || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(image)) {
      return json({ error: "Chybí platná fotografie." }, 400, corsHeaders);
    }
    if (image.length > 9_000_000) {
      return json({ error: "Fotografie je příliš velká. Vyber menší obrázek." }, 413, corsHeaders);
    }

    const prompt = `Jsi pečlivý vizuální asistent pro katalogizaci vozidel Dopravního podniku města Brna (DPMB).
Prohlédni fotografii a vrať pouze JSON. Nehádej a nevymýšlej údaje.

Úkol:
1. Rozliš typ vozidla pouze podle viditelné konstrukce: Tramvaj, Trolejbus, Autobus, nebo Neznámé.
2. Výrobce a model uveď jen tehdy, když jsou na fotografii jasné rozpoznatelné znaky. Pokud si nejsi jistý, vrať prázdný řetězec.
3. Evidenční číslo přečti jen tehdy, když je skutečně viditelné na karoserii nebo v okně vozidla. Odliš evidenční číslo od čísla linky, cílové zastávky, reklamního textu, SPZ a jiných nápisů. Pokud je pochybnost, vrať prázdný řetězec.
4. Nepoužívej znalost běžných evidenčních řad jako důkaz, že číslo na fotografii je právě toto vozidlo.
5. Uveď stručné konkrétní vizuální důkazy. Pokud je vůz částečně zakrytý, rozmazaný nebo je číslo malé, sniž jistotu.
6. Nikdy neodvozuj místo, linku, směr ani datum z fotografie.

Vrať JSON s přesně těmito poli:
{
  "vehicle_type": "Tramvaj | Trolejbus | Autobus | Neznámé",
  "manufacturer": "",
  "model": "",
  "fleet_number": "",
  "confidence": 0.0,
  "fleet_number_confidence": 0.0,
  "visible_evidence": "",
  "needs_manual_check": true
}
confidence vyjadřuje jistotu typu a modelu v rozsahu 0 až 1. fleet_number_confidence vyjadřuje samostatnou jistotu přečtení evidenčního čísla. Pokud číslo není zřetelně přečtené, fleet_number musí být prázdný řetězec a needs_manual_check musí být true.`;

    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: env.OPENAI_MODEL || DEFAULT_MODEL,
        input: [{
          role: "user",
          content: [
            { type: "input_text", text: prompt },
            { type: "input_image", image_url: image, detail: "high" }
          ]
        }],
        max_output_tokens: 600,
        text: { format: { type: "json_object" } }
      })
    });

    const data = await aiResponse.json();
    if (!aiResponse.ok) {
      return json({ error: "AI služba vrátila chybu.", detail: data.error?.message || "Neznámá chyba." }, 502, corsHeaders);
    }

    const outputText = (data.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join("\n");

    if (!outputText) {
      return json({ error: "AI nevrátila rozpoznaný výsledek." }, 502, corsHeaders);
    }

    let result;
    try {
      const cleaned = outputText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      result = JSON.parse(cleaned);
    } catch {
      return json({ error: "Výsledek AI se nepodařilo přečíst." }, 502, corsHeaders);
    }

    return json({ result }, 200, corsHeaders);
  } catch (error) {
    return json({ error: "Požadavek se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
  }
}

function supabaseHeaders(env, extra = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    "apikey": key,
    "Authorization": `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra
  };
}

function hasPublicDatabase(env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

async function searchPublicSightings(url, env, corsHeaders) {
  if (!hasPublicDatabase(env)) {
    return json({ error: "Ve Workeru chybí nastavení veřejné databáze." }, 500, corsHeaders);
  }
  try {
    const query = (url.searchParams.get("q") || "")
      .trim().replace(/[(),.*%]/g, " ").slice(0, 60).trim();
    const endpoint = new URL(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/public_sightings`);
    endpoint.searchParams.set("select", "id,username,avatar,avatar_color,accessory,vehicle_type,model,fleet_number,place,spotted_on,created_at");
    endpoint.searchParams.set("order", "created_at.desc");
    endpoint.searchParams.set("limit", "50");
    if (query) {
      const term = `*${query}*`;
      endpoint.searchParams.set("or", `(username.ilike.${term},vehicle_type.ilike.${term},model.ilike.${term},fleet_number.ilike.${term},place.ilike.${term})`);
    }

    const response = await fetch(endpoint, {
      headers: supabaseHeaders(env)
    });
    const data = await response.json();
    if (!response.ok) {
      return json({ error: "Veřejná spatření se nepodařilo načíst.", detail: data.message || "" }, 502, corsHeaders);
    }
    return json({ results: data || [] }, 200, corsHeaders);
  } catch (error) {
    return json({ error: "Vyhledávání se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
  }
}

async function createPublicSighting(request, env, corsHeaders) {
  if (!hasPublicDatabase(env)) {
    return json({ error: "Ve Workeru chybí nastavení veřejné databáze." }, 500, corsHeaders);
  }
  try {
    const body = await request.json();
    const username = String(body.username || "").trim();
    const vehicleType = String(body.vehicle_type || "");
    const model = String(body.model || "").trim().slice(0, 80);
    const fleetNumber = String(body.fleet_number || "").trim().slice(0, 12);
    const place = String(body.place || "").trim().slice(0, 100);
    const spottedOn = body.spotted_on ? new Date(body.spotted_on) : new Date();

    if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
      return json({ error: "Uživatelské jméno nemá správný formát." }, 400, corsHeaders);
    }
    if (!ALLOWED_TYPES.has(vehicleType)) {
      return json({ error: "Neplatný typ vozidla." }, 400, corsHeaders);
    }
    if (!model || !/^\d{1,6}$/.test(fleetNumber)) {
      return json({ error: "Doplň model a platné evidenční číslo." }, 400, corsHeaders);
    }
    if (Number.isNaN(spottedOn.getTime())) {
      return json({ error: "Neplatné datum spatření." }, 400, corsHeaders);
    }

    const avatar = ALLOWED_AVATARS.has(body.avatar) ? body.avatar : "🚎";
    const avatarColor = /^#[0-9a-f]{6}$/i.test(String(body.avatar_color || ""))
      ? body.avatar_color : "#a51f2b";
    const accessory = ALLOWED_ACCESSORIES.has(body.accessory) ? body.accessory : "none";

    const row = {
      username,
      avatar,
      avatar_color: avatarColor,
      accessory,
      vehicle_type: vehicleType,
      model,
      fleet_number: fleetNumber,
      place,
      spotted_on: spottedOn.toISOString()
    };

    const response = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/public_sightings`, {
      method: "POST",
      headers: supabaseHeaders(env, { "Prefer": "return=representation" }),
      body: JSON.stringify(row)
    });
    const data = await response.json();
    if (!response.ok) {
      return json({ error: "Veřejné spatření se nepodařilo uložit.", detail: data.message || "" }, 502, corsHeaders);
    }
    return json({ result: data?.[0] || null }, 201, corsHeaders);
  } catch (error) {
    return json({ error: "Zveřejnění se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
  }
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}
