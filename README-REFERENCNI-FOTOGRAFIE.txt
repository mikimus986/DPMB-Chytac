DPMB CHYTAČ – REFERENČNÍ FOTOGRAFIE

Tato verze aplikace umí předat AI referenční fotografie uložené v poli
public.vehicle_catalog.reference_image_urls.

DŮLEŽITÉ:
- Samotné bmhd_url a dpmb_url jsou pouze odkazy na stránky, ne fotografie.
- Do reference_image_urls patří přímé HTTPS adresy obrazových souborů (JPG, PNG, WEBP).
- Podporované hosty jsou static.bmhd.cz, bmhd.cz, www.bmhd.cz, dpmb.cz a www.dpmb.cz.
- U každého modelu je vhodné uložit reprezentativní fotografii, ideálně z více úhlů.
- Worker načítá maximálně 30 jedinečných referenčních fotografií na jednu analýzu.
- AI použije fotografie jako pomůcku pro určení modelu; evidenční číslo musí stále skutečně přečíst z nahrané fotografie.
- Před ukládáním nebo automatickým používáním cizích fotografií ověř podmínky jejich použití a případná autorská oprávnění. Veřejná dostupnost fotografie sama o sobě neznamená povolení k dalšímu použití.

Příklad doplnění jedné referenční fotografie do modelu:
UPDATE public.vehicle_catalog
SET reference_image_urls = ARRAY['https://static.bmhd.cz/cesta/k/fotografii.jpg'],
    reference_notes = 'Pohled zepředu'
WHERE id = 'model:tram:45t';

Tento příklad je pouze vzor. URL i ID modelu musí odpovídat skutečným údajům.
