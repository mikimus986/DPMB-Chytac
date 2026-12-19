/**
 * DPMB Chytač – Cloudflare Worker
 *
 * Required Worker secret:
 *   OPENAI_API_KEY = your OpenAI API key
 *
 * Optional Worker variable:
 *   OPENAI_MODEL = gpt-4.1-mini
 *
 * Deploy as a Cloudflare Worker. Do not put the API key in GitHub Pages files.
 */
const DEFAULT_MODEL = "gpt-4.1-mini";

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN;
    const requestOrigin = request.headers.get("Origin") || "";
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin || "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };

    // Configure ALLOWED_ORIGIN to the exact GitHub Pages origin.
    // CORS is not authentication; also configure Cloudflare rate limiting.
    if (!allowedOrigin || requestOrigin !== allowedOrigin) {
      return new Response("Origin not allowed.", { status: 403 });
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/analyze") {
      return json({ error: "Endpoint nenalezen." }, 404, corsHeaders);
    }
    if (request.method !== "POST") {
      return json({ error: "Použij POST." }, 405, corsHeaders);
    }
    if (!env.OPENAI_API_KEY) {
      return json({ error: "Na serveru chybí nastavení AI klíče." }, 500, corsHeaders);
    }

    try {
      const body = await request.json();
      const image = body.image;
      if (typeof image !== "string" || !image.startsWith("data:image/")) {
        return json({ error: "Chybí fotografie." }, 400, corsHeaders);
      }
      if (image.length > 9_000_000) {
        return json({ error: "Fotografie je příliš velká. Vyber menší obrázek." }, 413, corsHeaders);
      }

      const prompt = `Jsi pomocník pro katalogizaci vozidel městské dopravy v Brně.
Analyzuj pouze to, co je na přiložené fotografii skutečně vidět.
Urči kategorii: Tramvaj, Trolejbus, Autobus, nebo Neznámé.
Odhadni výrobce a model jen pokud jsou vizuální znaky dostatečné.
Pokus se přečíst evidenční číslo vozidla. Nikdy ho nevymýšlej.
Pokud číslo není jasně čitelné, vrať prázdný řetězec a nízkou jistotu.
Neodvozuj evidenční číslo pouze z typu vozidla nebo běžných čísel na reklamě.
Neuváděj linku, směr ani místo, pokud to nelze přímo vyčíst z fotografie.
Vrať pouze JSON objekt s poli:
{
 "vehicle_type": "Tramvaj | Trolejbus | Autobus | Neznámé",
 "manufacturer": "text nebo prázdný řetězec",
 "model": "text nebo prázdný řetězec",
 "fleet_number": "text nebo prázdný řetězec",
 "confidence": 0.0,
 "fleet_number_confidence": 0.0,
 "visible_evidence": "stručný popis toho, co je čitelné",
 "needs_manual_check": true
}
Confidence je číslo od 0 do 1. Pokud si nejsi jistý evidenčním číslem, nastav fleet_number na prázdný řetězec a needs_manual_check na true.`;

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
          max_output_tokens: 500,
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
        return json({ error: "Výsledek AI se nepodařilo přečíst.", raw: outputText.slice(0, 1000) }, 502, corsHeaders);
      }

      return json({ result }, 200, corsHeaders);
    } catch (error) {
      return json({ error: "Požadavek se nepodařilo zpracovat.", detail: error.message }, 500, corsHeaders);
    }
  }
};

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers }
  });
}
