DPMB CHYTAC – ROZSIRENA VERZE BEZ API KLICU

CO JE NOVE
- Fotku lze vybrat z galerie nebo pořídit fotoaparátem.
- Po načtení fotografie se zobrazí „Analyzujeme vozidlo...“. MobileNet zkusí odhadnout obecný typ a Tesseract OCR přečíst možné 3–4místné číslo.
- Rozpoznávání používá obecný model MobileNet spuštěný v prohlížeči (TensorFlow.js). Nejde o model natrénovaný přímo na vozidla DPMB; může se splést nebo typ neurčit. Výsledek vždy zkontroluj a můžeš ho ručně změnit.
- OCR může navrhnout číslo z fotografie, ale může zaměnit číslo linky nebo jiný nápis – vždy ho ověř. Konkrétní model vozidla se automaticky neurčuje; doplň ho ručně, protože obecný model není natrénovaný na vozový park DPMB.
- Záznamy lze upravit: typ, model, evidenční číslo, místo, datum, poznámku i GPS polohu.
- Interaktivní mapa zobrazuje GPS polohu i polohu nalezenou podle zadaného názvu místa. Místo se vyhledává v OpenStreetMap (Nominatim); pokud vyhledání selže, záznam zůstane uložený, ale bez mapového bodu.
- Záznamy a fotografie se ukládají do IndexedDB v prohlížeči.

NASAZENI
1. Rozbal ZIP.
2. V GitHub repozitáři nahraď soubory index.html, style.css, app.js, manifest.webmanifest a sw.js.
3. Pokud v repozitáři zůstal worker.js, můžeš ho smazat – tato verze ho nepoužívá.
4. Commitni změny a počkej na GitHub Pages.
5. Po aktualizaci stránku obnov. Pokud se stále zobrazuje stará verze, zavři aplikaci a otevři ji znovu; Service Worker se aktualizuje automaticky.

DULEZITE
- Nejsou potřeba OpenAI, Cloudflare Worker ani API klíče.
- Při prvním rozpoznávání se z internetu stáhne TensorFlow.js, MobileNet a Tesseract OCR. Poté může prohlížeč model dočasně uchovat v cache; dostupnost závisí na prohlížeči a připojení.
- Mapa načítá mapové dlaždice z OpenStreetMap, takže také potřebuje internet.
- Fotografie a záznamy zůstávají v konkrétním zařízení/prohlížeči. Nejsou automaticky synchronizovány mezi telefonem a počítačem.
- Poloha je dobrovolná a pro automatické získání GPS musí být stránka otevřena přes HTTPS a uživatel musí povolit přístup k poloze.
- Původní záznamy v localStorage se při prvním spuštění kopírují do IndexedDB; původní data zůstávají jako záloha.
