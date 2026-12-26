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
 *   CATALOG_ADMIN_TOKEN = Secret (private key for catalog editing)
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
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Catalog-Admin-Token",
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

    if (url.pathname === "/vehicle-catalog/admin-check") {
      if (request.method !== "GET") return json({ error: "Použij GET." }, 405, corsHeaders);
      if (!isCatalogAdmin(request, env)) return json({ error: "Nesprávný administrační klíč katalogu." }, 403, corsHeaders);
      return json({ ok: true }, 200, corsHeaders);
    }

    if (url.pathname === "/vehicle-catalog") {
      if (request.method === "GET") return getVehicleCatalog(env, corsHeaders);
      if (!isCatalogAdmin(request, env)) return json({ error: "Pro úpravu katalogu je nutné administrační oprávnění." }, 403, corsHeaders);
      if (request.method === "POST") return saveCatalogVehicle(request, env, corsHeaders);
      if (request.method === "DELETE") return deleteCatalogVehicle(url, env, corsHeaders);
      return json({ error: "Nepodporovaná metoda." }, 405, corsHeaders);
    }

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

    // Načti katalog modelových řad a případných konkrétních evidenčních čísel.
    // Když databáze není dostupná, analýza pokračuje bez katalogového ověření.
    const catalog = await loadVehicleCatalog(env);
    const catalogText = catalog.length
      ? catalog.map(v => `- ${v.vehicle_type}: ${v.manufacturer || ""} ${v.model}${v.fleet_number ? ` (ev. č. ${v.fleet_number})` : ""}${v.status === "retired" ? " [vyřazené/historické]" : ""}`).join("\n")
      : "Katalog není dostupný; žádné katalogové ověření neprováděj.";
    const referenceImages = getReferenceImageUrls(catalog);

    const prompt = `Jsi pečlivý vizuální asistent pro katalogizaci vozidel Dopravního podniku města Brna (DPMB).
Prohlédni fotografii a vrať pouze JSON. Nehádej a nevymýšlej údaje.

KATALOG DPMB – POUŽIJ JAKO REFERENCI, NIKOLI JAKO DŮKAZ Z FOTOGRAFIE:
${catalogText}
Pokud vizuální znaky odpovídají některému modelu v katalogu, můžeš jej navrhnout. Samotná přítomnost modelu v katalogu neznamená, že je na fotografii. Evidenční číslo nikdy nedoplňuj podle rozsahů ani odhadem.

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
            { type: "input_image", image_url: image, detail: "high" },
            ...referenceImages.flatMap((reference, index) => ([
              {
                type: "input_text",
                text: `Referenční fotografie ${index + 1}: ${reference.vehicle_type}, ${reference.manufacturer} ${reference.model}. ${reference.notes}`.slice(0, 500)
              },
              { type: "input_image", image_url: reference.url, detail: "low" }
            ]))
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

    const catalogMatch = matchVehicleCatalog(result, catalog);
    result.catalog_match = catalogMatch;\n    result.reference_images_used = referenceImages.length;
    result.catalog_status = catalogMatch?.match_type === "fleet_number"
      ? "exact_vehicle"
      : catalogMatch?.match_type === "model"
        ? "model_only"
        : catalog.length ? "not_found" : "unavailable";
    return json({ result }, 200, corsHeaders);
  } catch (error) {
    return json({ error: "Požadavek se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
  }
}

async function loadVehicleCatalog(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return [];
  try {
    const url = new URL(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/vehicle_catalog`);
    url.searchParams.set("select", "id,vehicle_type,manufacturer,model,fleet_number,status,source_url,bmhd_url,dpmb_url,reference_image_urls,reference_notes,source_checked_at");
    url.searchParams.set("limit", "1000");
    const response = await fetch(url, { headers: supabaseHeaders(env) });
    if (!response.ok) return [];
    const rows = await response.json();
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}

function normalizeVehicleText(value) {
  return String(value || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
}

function matchVehicleCatalog(result, catalog) {
  if (!catalog.length) return null;
  const number = String(result.fleet_number || "").trim();
  const type = String(result.vehicle_type || "");
  const manufacturer = normalizeVehicleText(result.manufacturer);
  const model = normalizeVehicleText(result.model);
  if (number) {
    const exact = catalog.find(v => String(v.fleet_number || "").trim() === number && (!type || v.vehicle_type === type));
    if (exact) return { match_type: "fleet_number", vehicle: exact };
  }
  if (model) {
    const candidates = catalog.filter(v => {
      if (type && v.vehicle_type !== type) return false;
      const catalogModel = normalizeVehicleText(v.model);
      const catalogManufacturer = normalizeVehicleText(v.manufacturer);
      const modelMatch = catalogModel && (model === catalogModel || model.includes(catalogModel) || catalogModel.includes(model));
      const makerMatch = !manufacturer || !catalogManufacturer || manufacturer.includes(catalogManufacturer) || catalogManufacturer.includes(manufacturer);
      return modelMatch && makerMatch;
    });
    if (candidates.length === 1) return { match_type: "model", vehicle: candidates[0] };
    if (candidates.length > 1) return { match_type: "model_candidates", candidates: candidates.slice(0, 5) };
  }
  return null;
}


function getReferenceImageUrls(catalog) {
  const allowedHosts = new Set(["static.bmhd.cz", "www.bmhd.cz", "bmhd.cz", "www.dpmb.cz", "dpmb.cz"]);
  const seen = new Set();
  const images = [];
  for (const vehicle of catalog) {
    const urls = Array.isArray(vehicle.reference_image_urls) ? vehicle.reference_image_urls : [];
    for (const raw of urls) {
      if (typeof raw !== "string" || raw.length > 2000) continue;
      try {
        const parsed = new URL(raw);
        if (parsed.protocol !== "https:" || !allowedHosts.has(parsed.hostname)) continue;
        if (!/\.(jpe?g|png|webp)(?:$|[?#])/i.test(parsed.pathname + parsed.search)) continue;
        const normalized = parsed.href;
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        images.push({
          url: normalized,
          vehicle_type: vehicle.vehicle_type,
          manufacturer: vehicle.manufacturer || "",
          model: vehicle.model || "",
          notes: vehicle.reference_notes || ""
        });
        // Keep the request bounded; prefer one representative image per model.
        if (images.length >= 30) return images;
      } catch {}
    }
  }
  return images;
}

async function getVehicleCatalog(env, corsHeaders) {
  const catalog = await loadVehicleCatalog(env);
  if (!catalog.length) return json({ results: [], message: "Katalog je prázdný nebo nedostupný." }, 200, corsHeaders);
  return json({ results: catalog }, 200, corsHeaders);
}

function isCatalogAdmin(request, env) {
  const expected = String(env.CATALOG_ADMIN_TOKEN || "");
  const supplied = String(request.headers.get("X-Catalog-Admin-Token") || "");
  return Boolean(expected && supplied && supplied === expected);
}

async function saveCatalogVehicle(request, env, corsHeaders) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Databáze katalogu není nakonfigurovaná." }, 500, corsHeaders);
  }

  try {
    const body = await request.json();
    const vehicleType = String(body.vehicle_type || "").trim();
    const manufacturer = String(body.manufacturer || "").trim().slice(0, 80);
    const model = String(body.model || "").trim().slice(0, 100);
    const fleetNumber = String(body.fleet_number || "").trim().slice(0, 12);
    const status = String(body.status || "active").trim();

    if (!ALLOWED_TYPES.has(vehicleType)) return json({ error: "Vyber platný typ vozidla." }, 400, corsHeaders);
    if (!manufacturer || !model) return json({ error: "Vyplň výrobce i model." }, 400, corsHeaders);
    if (fleetNumber && !/^\d{1,6}$/.test(fleetNumber)) return json({ error: "Evidenční číslo musí obsahovat 1 až 6 číslic." }, 400, corsHeaders);
    if (!["active", "retired"].includes(status)) return json({ error: "Neplatný stav vozidla." }, 400, corsHeaders);

    const row = {
      vehicle_type: vehicleType,
      manufacturer,
      model,
      fleet_number: fleetNumber || null,
      status
    };
    const base = `${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/vehicle_catalog`;
    let endpoint = base;
    let method = "POST";

    if (body.id !== undefined && body.id !== null && String(body.id).trim()) {
      endpoint += `?id=eq.${encodeURIComponent(String(body.id).trim())}`;
      method = "PATCH";
    }

    const response = await fetch(endpoint, {
      method,
      headers: supabaseHeaders(env, { "Prefer": "return=representation" }),
      body: JSON.stringify(row)
    });
    const data = await response.json().catch(() => []);
    if (!response.ok) {
      return json({ error: "Záznam katalogu se nepodařilo uložit.", detail: data.message || data.details || "" }, 502, corsHeaders);
    }
    if (method === "PATCH" && (!Array.isArray(data) || !data.length)) {
      return json({ error: "Upravovaný záznam nebyl v katalogu nalezen." }, 404, corsHeaders);
    }
    return json({ result: Array.isArray(data) ? data[0] || null : null }, 200, corsHeaders);
  } catch (error) {
    return json({ error: "Uložení katalogu se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
  }
}

async function deleteCatalogVehicle(url, env, corsHeaders) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: "Databáze katalogu není nakonfigurovaná." }, 500, corsHeaders);
  }
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return json({ error: "Chybí ID záznamu." }, 400, corsHeaders);

  try {
    const endpoint = new URL(`${env.SUPABASE_URL.replace(/\\/+$/, "")}/rest/v1/vehicle_catalog`);
    endpoint.searchParams.set("id", `eq.${id}`);
    const response = await fetch(endpoint, {
      method: "DELETE",
      headers: supabaseHeaders(env, { "Prefer": "return=representation" })
    });
    const data = await response.json().catch(() => []);
    if (!response.ok) {
      return json({ error: "Záznam katalogu se nepodařilo smazat.", detail: data.message || "" }, 502, corsHeaders);
    }
    if (!Array.isArray(data) || !data.length) return json({ error: "Záznam nebyl nalezen." }, 404, corsHeaders);
    return json({ ok: true }, 200, corsHeaders);
  } catch (error) {
    return json({ error: "Mazání katalogu se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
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
