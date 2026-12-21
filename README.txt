DPMB CHYTAČ – MÍSTNÍ SBÍRKA + VEŘEJNÉ VYHLEDÁVÁNÍ

CO APLIKACE UMÍ
- Není potřeba registrace, heslo ani přihlášení. Hráč si pouze zvolí přezdívku.
- Soukromé záznamy, fotografie, poznámky, GPS, historie a profil se ukládají do IndexedDB/localStorage v konkrétním zařízení a prohlížeči.
- Veřejné spatření se odešle na server pouze po zaškrtnutí „Zveřejnit ve vyhledávání ostatních hráčů“.
- Veřejný záznam obsahuje přezdívku, avatar, typ, model, evidenční číslo, text místa a datum. Fotografie, poznámka a GPS souřadnice se neposílají.
- Veřejná stránka umožňuje vyhledávat spatření ostatních hráčů.
- Profil umožňuje vybrat dopravní avatar, barvu a odemčený kosmetický doplněk.
- Odměny se odemykají podle počtu různých evidenčních čísel v místní sbírce:
  0 – Základní avatar
  10 – Dopravní čepice
  25 – Řidičská uniforma
  45 – Zlatý odznak
  70 – Speciální DP oděv
  100 – Legendární doplněk
- Opakované spatření stejného evidenčního čísla další odměnu nepřidá.
- Analýza fotografie nejprve použije AI Cloudflare Worker; při výpadku zkusí místní MobileNet a OCR. Výsledek vždy zkontroluj.

DŮLEŽITÉ K SOUKROMÍ
- Soukromá sbírka se mezi zařízeními nesynchronizuje. Vymazání dat prohlížeče může odstranit místní sbírku.
- Záznamy, které byly v předchozí verzi pouze v Supabase a nikdy se nestáhly do tohoto prohlížeče, se do nové místní sbírky automaticky nepřenesou. Předchozí přihlášená verze při běžném použití kopírovala cloudové záznamy do IndexedDB; pokud se tak stalo, zůstanou v zařízení.
- Přezdívka není ověřený účet. Jiný hráč může použít stejnou přezdívku nebo se za ni vydávat.
- Veřejné záznamy může vidět každý, kdo používá veřejné vyhledávání. Nezveřejňuj citlivé údaje ani přesnou adresu.
- Veřejné spatření nelze v této verzi spravovat ani odstranit z profilu hráče. Před odesláním si údaje zkontroluj.
- Pro veřejné vyhledávání a AI je potřeba internet.
- Analýza načítá katalog z tabulky vehicle_catalog. Pokud najde přesné evidenční číslo, označí přesnou shodu; pokud najde jen modelovou řadu, označí pouze shodu modelu. Katalogový nález není důkazem, že je číslo na fotografii správně přečtené – hráč jej musí ověřit.
- Výchozí modelový katalog je převzat z veřejného přehledu vozového parku DPMB: https://www.dpmb.cz/nas-vozovy-park. Úplná evidence čísel se musí doplnit zvlášť.
- Nikdy nevkládej Supabase service_role key ani OpenAI API key do souborů projektu nebo GitHubu.

NASAZENÍ NA GITHUB PAGES
1. Rozbal ZIP.
2. Nahraď v repozitáři všechny soubory ze ZIPu. Složka projektu musí obsahovat index.html v kořeni.
3. Commitni změny a počkej na GitHub Pages.
4. Aplikace už nepoužívá Supabase Auth ani supabase-config.js. Staré tabulky profiles/sightings ani starý login Worker nemaž – tato verze je pouze přestane používat.

NASTAVENÍ VEŘEJNÉ DATABÁZE
1. V Supabase otevři SQL Editor.
2. Obsah souboru public-sightings.sql vlož do editoru a spusť.
3. Obsah souboru vehicle-catalog.sql vlož do nového SQL dotazu a spusť. Vytvoří katalog modelových řad a vloží výchozí modely podle veřejného přehledu DPMB.
4. Katalog modelů neobsahuje automaticky všechna evidenční čísla. Pro přesné ověřování konkrétního vozu je potřeba doplnit řádky s evidenčními čísly do vehicle_catalog (status active/retired/service/museum podle skutečnosti).
5. Veřejný klient k tabulkám nemá přímý přístup; čte je pouze Worker přes service_role.

AKTUALIZACE CLOUDFLARE WORKERU
Aplikace používá existující Worker:
https://dpmb-chytac-ai.mikimus9.workers.dev

1. V Cloudflare otevři Workers & Pages → dpmb-chytac-ai.
2. Nahraď kód Workeru obsahem worker.js a nasaď novou verzi.
3. V Settings → Variables and Secrets nastav:
   - ALLOWED_ORIGIN = https://mikimus986.github.io
   - SUPABASE_URL = https://gxqgwyiluyfppapjjlhn.supabase.co
   - OPENAI_MODEL = gpt-4.1-mini (volitelné)
4. Jako Cloudflare Secrets nastav:
   - OPENAI_API_KEY = tvůj OpenAI API klíč
   - SUPABASE_SERVICE_ROLE_KEY = Supabase service_role secret key
5. Tajné klíče nikam neposílej a nevkládej je do GitHubu. Nastavení účtů a případné placené služby musí spravovat rodič/zákonný zástupce.
6. V Cloudflare nastav rate limiting pro Worker, zejména pro POST /public-sightings a /analyze. CORS samo o sobě není ochrana proti zneužití.

KDYŽ NEFUNGUJE VEŘEJNÉ VYHLEDÁVÁNÍ
- Zkontroluj, zda byla spuštěna SQL migrace public-sightings.sql.
- Zkontroluj proměnné a Secrets Workeru.
- Ověř, že ALLOWED_ORIGIN je přesně https://mikimus986.github.io.
- Po změně Workeru počkej na nasazení a obnov aplikaci.

POZNÁMKA K AI
AI může chybně určit typ, model nebo evidenční číslo. Číslo nikdy neukládá bez kontroly hráčem. Kvalita rozpoznání závisí na ostrosti, světle, úhlu a velikosti vozidla na fotografii.
