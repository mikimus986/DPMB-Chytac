DPMB CHYTAC – VERZE S PRIHLASOVANIM SUPABASE

NASAZENI
1. Nahraj obsah teto slozky do GitHub repozitare DPMB-Chytac a potvrď zmeny.
2. V souboru supabase-config.js jsou Project URL a Publishable key. Jde o verejne klientské udaje; nikdy sem nevkladej service_role/secret key.
3. V Cloudflare Workeru dpmb-chytac-login nastav v Production:
   SUPABASE_URL = Project URL
   SUPABASE_ANON_KEY = Publishable key
   ALLOWED_ORIGIN = https://mikimus986.github.io
   SUPABASE_SERVICE_ROLE_KEY = tajny service role key jako Secret
4. Worker musi mit endpoint POST /login a musi vracet JSON session ze Supabase Auth.
5. Worker adresa je nastavena v supabase-config.js. Pokud se URL Workeru lisi, uprav window.DPMB_LOGIN_WORKER.
6. Supabase Authentication musi mit povoleny Email provider a potvrzeni e-mailu.
7. Supabase SQL musi obsahovat tabulky profiles a sightings, RLS pravidla pro vlastnika zaznamu a bucket sighting-photos s pravidly podle prvni slozky = auth.uid().

REGISTRACE
Uzivatelske jmeno: 3–24 znaku, mala pismena a-z, cisla a podtrzitko.
Heslo: nejmene 8 znaku.
Po registraci je nutne potvrdit e-mail. Potom se lze prihlasit uzivatelskym jmenem a heslem.

DATA
Pri prihlaseni aplikace nacita zaznamy z Supabase. Fotografie se ukladaji do soukromeho bucketu sighting-photos.
Drivejsi lokalni zaznamy zustavaji v IndexedDB tohoto prohlizece; tato verze je automaticky nenahrava do cloudu. Pred migraci je treba pripravit a otestovat samostatny import.
Prihlaseni vyzaduje internet. Bez prihlaseni se osobni sbirka nezobrazi.
