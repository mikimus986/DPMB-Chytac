DPMB CHYTAČ – VERZE BEZ AI

Obsah:
- index.html
- style.css
- app.js
- manifest.webmanifest
- sw.js

NASAZENÍ
1. Rozbal ZIP.
2. V GitHub repozitáři otevři hlavní složku (main).
3. Nahraď soubory index.html, style.css, app.js, manifest.webmanifest a sw.js.
4. Smaž worker.js z repozitáře – tato verze ho nepotřebuje.
5. Commitni změny a počkej na GitHub Pages.

ULOŽENÍ DAT A MIGRACE
- Nové záznamy a fotografie se ukládají do IndexedDB v prohlížeči.
- Při prvním spuštění se staré záznamy z localStorage automaticky zkopírují do IndexedDB.
- Původní localStorage záznamy zůstávají zachované jako záloha.
- Data jsou pouze v tomto zařízení/prohlížeči; nejsou synchronizována mezi zařízeními.
- Před velkou aktualizací si doporučujeme uchovat kopii původního ZIPu.

BEZ AI
- Žádné volání OpenAI ani Cloudflare Worker.
- Žádný API klíč není potřeba.
- Typ, výrobce/model a evidenční číslo se zadávají ručně.

POZNÁMKA
Mapa zatím vypisuje záznamy s GPS polohou a nabízí otevření polohy v OpenStreetMap.
