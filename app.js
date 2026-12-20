
// DPMB Chytač – osobní evidence vozidel, mapa a orientační rozpoznání.
// Účty: uživatelské jméno + heslo, bez skutečného e-mailu.
// Každý přihlášený uživatel načítá pouze vlastní záznamy ze Supabase.

const DB_NAME = "dpmb_chytac_db", DB_VERSION = 1, STORE = "records";
const LEGACY_KEY = "dpmb_chytac_records_v1";
const LOGIN_WORKER_URL = (
  window.DPMB_LOGIN_WORKER ||
  "https://dpmb-chytac-login.mikimus9.workers.dev"
).replace(/\/+$/, "");

let records = [], photoData = "", geo = null, db, map, mapMarkers = [];
let editingId = null, editGeo = null, authUser = null, cloudReady = false;
const $ = id => document.getElementById(id);
const sb = window.supabaseClient;

// Supabase vyžaduje e-mailový identifikátor.
// Použijeme interní adresu, na kterou se neposílají skutečné e-maily.
function usernameToInternalEmail(username) {
  return `${username.toLowerCase()}@accounts.dpmb-chytac.invalid`;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) {
        r.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function dbGetAll() {
  if (authUser && cloudReady) return loadCloudRecords();

  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE, "readonly")
      .objectStore(STORE).getAll();
    r.onsuccess = () => resolve(r.result || []);
    r.onerror = () => reject(r.error);
  });
}

async function dbPut(item) {
  if (authUser && cloudReady) await saveCloudRecord(item);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function dbDelete(id) {
  if (authUser && cloudReady) {
    const { error } = await sb.from("sightings")
      .delete().eq("id", String(id));
    if (error) throw error;
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function showAuth(message = "") {
  $("authView").hidden = false;
  $("topbar").hidden = true;
  $("appMain").hidden = true;
  $("bottomNav").hidden = true;
  $("authStatus").textContent = message;
}

function showApp() {
  $("authView").hidden = true;
  $("topbar").hidden = false;
  $("appMain").hidden = false;
  $("bottomNav").hidden = false;
  $("accountName").textContent =
    authUser?.user_metadata?.username || "Můj účet";
}

$("authSwitch").onclick = () => {
  const signup = $("signupForm").hidden;
  $("signupForm").hidden = !signup;
  $("loginForm").hidden = signup;
  $("authTitle").textContent = signup ? "Registrace" : "Přihlášení";
  $("authDescription").textContent = signup
    ? "Vytvoř si vlastní účet a soukromou sbírku."
    : "Přihlas se do své osobní sbírky vozidel.";
  $("authSwitch").textContent = signup
    ? "Už máš účet? Přihlas se"
    : "Nemáš účet? Zaregistruj se";
  $("authStatus").textContent = "";
};

// REGISTRACE – pouze uživatelské jméno a heslo.
$("signupForm").addEventListener("submit", async e => {
  e.preventDefault();

  const btn = e.submitter;
  btn.disabled = true;
  $("authStatus").textContent = "Vytvářím účet…";

  const username = $("signupUsername").value.trim().toLowerCase();
  const password = $("signupPassword").value;
  const email = usernameToInternalEmail(username);

  try {
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      throw new Error(
        "Uživatelské jméno musí mít 3–24 znaků. Použij písmena bez diakritiky, čísla a podtržítko."
      );
    }

    if (password.length < 8) {
      throw new Error("Heslo musí mít alespoň 8 znaků.");
    }

    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: {
        data: { username }
      }
    });

    if (error) {
      if (
        error.message?.toLowerCase().includes("duplicate") ||
        error.message?.toLowerCase().includes("unique")
      ) {
        throw new Error("Toto uživatelské jméno už někdo používá.");
      }
      throw error;
    }

    if (data.session) {
      $("authStatus").textContent = "Účet byl vytvořen. Přihlašuji tě…";
    } else {
      $("authStatus").textContent =
        "Účet byl vytvořen. Nyní se přihlas svým uživatelským jménem a heslem.";
      $("signupForm").reset();
      $("authSwitch").click();
    }
  } catch (err) {
    console.error("Registrace:", err);
    $("authStatus").textContent =
      err.message || "Registrace se nezdařila.";
  } finally {
    btn.disabled = false;
  }
});

// PŘIHLÁŠENÍ – Worker převede uživatelské jméno na interní účet.
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();

  const btn = e.submitter;
  btn.disabled = true;
  $("authStatus").textContent = "Přihlašuji…";

  try {
    const username = $("loginUsername").value.trim().toLowerCase();
    const password = $("loginPassword").value;

    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      throw new Error("Zkontroluj uživatelské jméno.");
    }

    const response = await fetch(`${LOGIN_WORKER_URL}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });

    const payload = await response.json();

    if (!response.ok) {
      throw new Error(
        payload.error || "Přihlášení se nezdařilo."
      );
    }

    const { data, error } = await sb.auth.setSession({
      access_token: payload.access_token,
      refresh_token: payload.refresh_token
    });

    if (error) throw error;

    authUser = data.user;
    await enterApp();
  } catch (err) {
    console.error("Přihlášení:", err);
    $("authStatus").textContent =
      err.message || "Přihlášení se nezdařilo.";
  } finally {
    btn.disabled = false;
  }
});

// ODHLÁŠENÍ
$("logoutBtn").onclick = async () => {
  await sb.auth.signOut();
  authUser = null;
  cloudReady = false;
  records = [];
  render();
  showAuth("Byl(a) jsi odhlášen(a).");
};

// ULOŽENÍ DO SOUKROMÉ DATABÁZE
async function saveCloudRecord(item) {
  let photo_path = item.photo_path || null;

  if (item.photo && item.photo.startsWith("data:")) {
    const blob = await (await fetch(item.photo)).blob();
    photo_path = `${authUser.id}/${item.id}.jpg`;

    const { error } = await sb.storage
      .from("sighting-photos")
      .upload(photo_path, blob, {
        contentType: "image/jpeg",
        upsert: true
      });

    if (error) throw error;
  }

  const row = {
    id: String(item.id),
    user_id: authUser.id,
    vehicle_type: item.type,
    model: item.model,
    fleet_number: item.number,
    place: item.place,
    latitude: item.geo?.lat ?? null,
    longitude: item.geo?.lon ?? null,
    photo_path,
    note: item.note,
    created_at: item.date,
    updated_at: new Date().toISOString()
  };

  const { error } = await sb.from("sightings").upsert(row);
  if (error) throw error;
}

// NAČTENÍ POUZE VLASTNÍCH ZÁZNAMŮ
async function loadCloudRecords() {
  const { data, error } = await sb.from("sightings")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;

  const out = [];

  for (const row of data || []) {
    let photo = "";

    if (row.photo_path) {
      const { data: img } = await sb.storage
        .from("sighting-photos")
        .createSignedUrl(row.photo_path, 3600);

      photo = img?.signedUrl || "";
    }

    out.push({
      id: row.id,
      type: row.vehicle_type || "Jiné",
      model: row.model || "",
      number: row.fleet_number || "",
      place: row.place || "",
      note: row.note || "",
      photo,
      photo_path: row.photo_path || null,
      date: row.created_at,
      geo: row.latitude != null && row.longitude != null
        ? { lat: row.latitude, lon: row.longitude }
        : null
    });
  }

  return out;
}

async function enterApp() {
  showApp();
  cloudReady = true;

  try {
    records = await loadCloudRecords();

    for (const r of records) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(r);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }

    records.sort((a, b) => new Date(b.date) - new Date(a.date));
    render();
  } catch (err) {
    cloudReady = false;
    showAuth(
      "Nepodařilo se načíst tvoje záznamy: " +
      (err.message || "chyba databáze")
    );
    throw err;
  }
}

async function migrateLegacyRecords() {
  let old = [];

  try {
    old = JSON.parse(localStorage.getItem(LEGACY_KEY) || "[]");
  } catch {}

  if (!Array.isArray(old) || !old.length) return;

  const existing = await dbGetAll();
  const ids = new Set(existing.map(x => String(x.id)));

  for (const r of old) {
    if (!ids.has(String(r.id))) {
      await dbPut({
        ...r,
        id: r.id ?? Date.now() + Math.random(),
        type: r.type || "Jiné",
        model: r.model || "",
        number: r.number || "",
        place: r.place || "",
        note: r.note || "",
        photo: r.photo || "",
        date: r.date || new Date().toISOString(),
        geo: r.geo || null
      });
    }
  }

  localStorage.setItem(
    LEGACY_KEY + "_migrated",
    new Date().toISOString()
  );
}

function showView(id) {
  document.querySelectorAll(".view").forEach(v =>
    v.classList.toggle("active", v.id === id)
  );

  document.querySelectorAll(".nav-item").forEach(b =>
    b.classList.toggle("active", b.dataset.view === id)
  );

  window.scrollTo({ top: 0, behavior: "smooth" });

  if (id === "mapView") setTimeout(renderMap, 100);
}

document.querySelectorAll("[data-view]").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.view))
);

document.querySelectorAll("[data-go]").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.go))
);

$("settingsBtn").onclick = () => $("infoDialog").showModal();
$("closeDialog").onclick = () => $("infoDialog").close();

function compressImage(dataUrl, maxSize = 1500, quality = .76) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const scale = Math.min(
        1,
        maxSize / Math.max(img.width, img.height)
      );

      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));

      const ctx = c.getContext("2d");
      if (!ctx) return reject(new Error("Nelze zpracovat fotografii."));

      ctx.drawImage(img, 0, 0, c.width, c.height);

      try {
        resolve(c.toDataURL("image/jpeg", quality));
      } catch (e) {
        reject(e);
      }
    };

    img.onerror = () =>
      reject(new Error("Fotografii se nepodařilo načíst."));

    img.src = dataUrl;
  });
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

$("galleryBtn").onclick = () => $("photoInput").click();
$("cameraBtn").onclick = () => $("cameraInput").click();

async function handlePhoto(file) {
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    alert("Vyber prosím obrazový soubor.");
    return;
  }

  photoData = "";
  $("photoLabel").textContent = "Zpracovávám fotografii…";
  $("recognitionStatus").textContent = "Analyzujeme vozidlo...";

  try {
    photoData = await compressImage(await readFile(file));
    $("photoPreview").src = photoData;
    $("photoPreview").hidden = false;
    $("photoLabel").textContent = file.name;
    await analyzeVehicle(photoData);
  } catch (e) {
    console.error(e);
    photoData = "";
    $("photoLabel").textContent =
      "Fotografii se nepodařilo načíst.";
    $("recognitionStatus").textContent =
      e.message || "Analýza se nepodařila. Údaje můžeš zadat ručně.";
  }
}

$("photoInput").addEventListener("change", e =>
  handlePhoto(e.target.files?.[0])
);

$("cameraInput").addEventListener("change", e =>
  handlePhoto(e.target.files?.[0])
);

let mobileNetModel = null, modelLoading = null;

async function getClassifier() {
  if (!window.mobilenet || !window.tf) {
    throw new Error(
      "Klasifikační model není dostupný. Zkontroluj připojení k internetu."
    );
  }

  if (mobileNetModel) return mobileNetModel;

  if (!modelLoading) {
    modelLoading = window.mobilenet.load({
      version: 2,
      alpha: 1.0
    });
  }

  mobileNetModel = await modelLoading;
  return mobileNetModel;
}

async function recognizeType(dataUrl) {
  const model = await getClassifier();
  const img = new Image();

  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
    img.src = dataUrl;
  });

  const predictions = await model.classify(img, 12);
  const ranked = predictions.map(p => ({
    label: p.className.toLowerCase(),
    probability: p.probability
  }));

  const find = patterns =>
    ranked.find(p => patterns.some(re => re.test(p.label)));

  const tram = find([/streetcar/, /tramcar/, /tramway/]);
  const trolley = find([/trolleybus/, /trolley bus/]);
  const bus = find([
    /minibus/,
    /school bus/,
    /passenger van/,
    /^bus /,
    /\bbus\b/
  ]);

  const best = [
    { type: "Tramvaj", p: tram },
    { type: "Trolejbus", p: trolley },
    { type: "Autobus", p: bus }
  ]
    .filter(x => x.p)
    .sort((a, b) => b.p.probability - a.p.probability)[0];

  if (!best || best.p.probability < 0.08) {
    return {
      type: "",
      confidence: 0,
      labels: predictions.map(p => p.className)
    };
  }

  return {
    type: best.type,
    confidence: best.p.probability,
    labels: predictions.map(p => p.className)
  };
}

async function readFleetNumber(dataUrl) {
  if (!window.Tesseract) {
    throw new Error("OCR knihovna není dostupná.");
  }

  const result = await Tesseract.recognize(
    dataUrl,
    "eng",
    {
      logger: m => {
        if (m.status === "recognizing text") {
          $("recognitionStatus").textContent =
            `Analyzujeme vozidlo... čtení nápisů ${Math.round(
              (m.progress || 0) * 100
            )} %`;
        }
      }
    }
  );

  const text = result.data?.text || "";
  const candidates = [...text.matchAll(/\b\d{3,4}\b/g)]
    .map(m => m[0]);

  const counts = new Map();
  candidates.forEach(n =>
    counts.set(n, (counts.get(n) || 0) + 1)
  );

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

async function analyzeVehicle(dataUrl) {
  const status = $("recognitionStatus");
  status.textContent = "Analyzujeme vozidlo...";

  const results = await Promise.allSettled([
    recognizeType(dataUrl),
    readFleetNumber(dataUrl)
  ]);

  const typeResult =
    results[0].status === "fulfilled" ? results[0].value : null;

  const numberResult =
    results[1].status === "fulfilled" ? results[1].value : "";

  const notes = [];

  if (typeResult?.type) {
    $("vehicleType").value = typeResult.type;
    notes.push(
      `Typ: ${typeResult.type} (orientační shoda ${Math.round(
        typeResult.confidence * 100
      )} %)`
    );
  } else {
    notes.push("Typ se nepodařilo určit – vyber ho ručně.");
  }

  if (numberResult) {
    $("fleetNumber").value = numberResult;
    notes.push(
      `Možné evidenční číslo: ${numberResult} – ověř, zda nejde o číslo linky.`
    );
  } else {
    notes.push("Evidenční číslo se nepodařilo přečíst – zadej ho ručně.");
  }

  if (!$("model").value.trim()) {
    $("model").placeholder =
      "Model nelze z této analýzy určit – doplň ručně";
  }

  notes.push(
    "Konkrétní model doplň ručně; rozpoznávač není natrénovaný na vozidla DPMB."
  );

  status.textContent = notes.join(" ");
}

function setCurrentLocation(target, statusEl) {
  if (!navigator.geolocation) {
    statusEl.textContent =
      "Tento prohlížeč polohu nepodporuje.";
    return;
  }

  statusEl.textContent = "Zjišťuji polohu…";

  navigator.geolocation.getCurrentPosition(
    pos => {
      target.lat = pos.coords.latitude;
      target.lon = pos.coords.longitude;
      statusEl.textContent = "GPS poloha byla nastavena.";
    },
    () => {
      statusEl.textContent =
        "Polohu se nepodařilo získat. Zkontroluj oprávnění prohlížeče.";
    },
    { enableHighAccuracy: true, timeout: 12000 }
  );
}

$("locationBtn").onclick = () =>
  setCurrentLocation(geo || (geo = {}), $("locationStatus"));

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function fmtDate(d) {
  return new Date(d).toLocaleString("cs-CZ", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function card(r) {
  const el = document.createElement("article");
  el.className = "record";

  const media = r.photo
    ? `<img src="${r.photo}" alt="Fotografie vozidla">`
    : `<div class="placeholder">🚌</div>`;

  const place = r.geo
    ? `${escapeHtml(r.place || "Místo neuvedeno")} · <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${r.geo.lat}&mlon=${r.geo.lon}#map=17/${r.geo.lat}/${r.geo.lon}">GPS</a>`
    : escapeHtml(r.place || "Místo neuvedeno");

  el.innerHTML = `
    ${media}
    <div class="record-info">
      <strong>${escapeHtml(r.number || "Bez čísla")} · ${escapeHtml(r.model || "Model neuveden")}</strong>
      <small>${escapeHtml(r.type)} · ${escapeHtml(fmtDate(r.date))}</small>
      <small>${place}</small>
      ${r.note ? `<p>${escapeHtml(r.note)}</p>` : ""}
      <div class="record-actions">
        <button class="text-btn edit-btn" type="button">Upravit</button>
        <button class="text-btn delete-btn" type="button">Smazat</button>
      </div>
    </div>
  `;

  el.querySelector(".edit-btn").onclick = () => openEdit(r);

  el.querySelector(".delete-btn").onclick = async () => {
    if (!confirm("Opravdu smazat tento záznam?")) return;
    await dbDelete(r.id);
    records = records.filter(x => x.id !== r.id);
    render();
  };

  return el;
}

function fillList(node, arr, empty) {
  node.innerHTML = "";

  if (!arr.length) {
    node.className = "record-list empty";
    node.textContent = empty;
    return;
  }

  node.className = "record-list";
  arr.forEach(r => node.appendChild(card(r)));
}

function render() {
  const unique = new Set(
    records.map(r => String(r.number || "").trim().toLowerCase())
      .filter(Boolean)
  ).size;

  $("totalCount").textContent = records.length;
  $("uniqueCount").textContent = unique;
  $("statsUnique").textContent = unique;
  $("tramCount").textContent =
    records.filter(r => r.type === "Tramvaj").length;
  $("trolleyCount").textContent =
    records.filter(r => r.type === "Trolejbus").length;
  $("busCount").textContent =
    records.filter(r => r.type === "Autobus").length;

  fillList(
    $("recentList"),
    records.slice(0, 3),
    "Zatím tu nic není. Přidej své první vozidlo!"
  );

  const q = ($("searchInput").value || "").toLowerCase().trim();

  fillList(
    $("historyList"),
    records.filter(r =>
      [r.number, r.model, r.type, r.place, r.note]
        .join(" ").toLowerCase().includes(q)
    ),
    "Zatím nemáš žádné záznamy."
  );

  fillList(
    $("mapList"),
    records.filter(r => r.place || r.geo),
    "Zatím nejsou uložená žádná místa."
  );

  if (map) renderMap();
}

$("searchInput").addEventListener("input", render);

let lastGeocodeAt = 0;

async function geocodePlace(place) {
  const q = String(place || "").trim();
  if (!q) return null;

  const wait = Math.max(
    0,
    1100 - (Date.now() - lastGeocodeAt)
  );

  if (wait) {
    await new Promise(resolve => setTimeout(resolve, wait));
  }

  lastGeocodeAt = Date.now();

  const search = async query => {
    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=cz&q=${encodeURIComponent(query)}`;

    const response = await fetch(url, {
      headers: { "Accept": "application/json" }
    });

    if (!response.ok) {
      throw new Error("Místo se nepodařilo vyhledat na mapě.");
    }

    return response.json();
  };

  let results = await search(q + ", Brno, Czechia");
  if (!results.length) results = await search(q + ", Czechia");
  if (!results.length) return null;

  return {
    lat: Number(results[0].lat),
    lon: Number(results[0].lon),
    source: "place-name",
    displayName: results[0].display_name || q
  };
}

async function resolvePlaceCoordinates(place, currentGeo, statusEl) {
  if (
    currentGeo &&
    Number.isFinite(Number(currentGeo.lat)) &&
    Number.isFinite(Number(currentGeo.lon))
  ) {
    return { ...currentGeo };
  }

  if (!place) return null;

  if (statusEl) {
    statusEl.textContent = `Hledám místo „${place}“ na mapě…`;
  }

  try {
    return await geocodePlace(place);
  } catch (err) {
    console.warn("Geokódování:", err);
    return null;
  }
}

$("recordForm").addEventListener("submit", async e => {
  e.preventDefault();

  const btn = e.submitter ||
    $("recordForm").querySelector('[type="submit"]');

  btn.disabled = true;
  const place = $("place").value.trim();

  try {
    const resolvedGeo = await resolvePlaceCoordinates(
      place,
      geo,
      $("locationStatus")
    );

    const item = {
      id: Date.now(),
      type: $("vehicleType").value,
      model: $("model").value.trim(),
      number: $("fleetNumber").value.trim(),
      place,
      note: $("note").value.trim(),
      photo: photoData,
      date: new Date().toISOString(),
      geo: resolvedGeo
    };

    await dbPut(item);
    records.unshift(item);
    e.target.reset();
    photoData = "";
    geo = null;

    $("photoPreview").hidden = true;
    $("photoPreview").removeAttribute("src");
    $("photoLabel").textContent =
      "Vyfotit nebo vybrat fotografii";
    $("recognitionStatus").textContent =
      "Po výběru fotografie se zobrazí průběh analýzy.";

    $("locationStatus").textContent = place
      ? (resolvedGeo
        ? "Místo bylo nalezeno a přidáno na mapu."
        : "Záznam uložen. Místo se nepodařilo najít na mapě.")
      : "Poloha je dobrovolná.";

    render();
    showView("historyView");
  } catch (err) {
    console.error(err);
    alert(
      "Záznam se nepodařilo uložit. Zkus menší fotografii nebo uvolni místo v zařízení."
    );
  } finally {
    btn.disabled = false;
  }
});

function toLocalInput(date) {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function openEdit(r) {
  editingId = r.id;
  editGeo = r.geo ? { ...r.geo } : null;

  $("editType").value = r.type || "Jiné";
  $("editModel").value = r.model || "";
  $("editNumber").value = r.number || "";
  $("editPlace").value = r.place || "";
  $("editDate").value = toLocalInput(r.date || new Date());
  $("editNote").value = r.note || "";

  $("editGeoStatus").textContent = editGeo
    ? `GPS: ${editGeo.lat.toFixed(5)}, ${editGeo.lon.toFixed(5)}`
    : "GPS poloha není nastavena.";

  $("editDialog").showModal();
}

$("closeEdit").onclick = () => $("editDialog").close();

$("editLocationBtn").onclick = () =>
  setCurrentLocation(editGeo || (editGeo = {}), $("editGeoStatus"));

$("clearLocationBtn").onclick = () => {
  editGeo = null;
  $("editGeoStatus").textContent = "GPS poloha byla odebrána.";
};

$("editForm").addEventListener("submit", async e => {
  e.preventDefault();

  const i = records.findIndex(r => r.id === editingId);
  if (i < 0) return;

  const old = records[i];
  const newPlace = $("editPlace").value.trim();
  let resolvedEditGeo = editGeo ? { ...editGeo } : null;

  if (
    resolvedEditGeo?.source === "place-name" &&
    newPlace !== old.place
  ) {
    resolvedEditGeo = null;
  }

  if (!resolvedEditGeo && newPlace) {
    resolvedEditGeo = await resolvePlaceCoordinates(
      newPlace,
      null,
      $("editGeoStatus")
    );
  }

  const updated = {
    ...old,
    type: $("editType").value,
    model: $("editModel").value.trim(),
    number: $("editNumber").value.trim(),
    place: newPlace,
    date: new Date($("editDate").value).toISOString(),
    note: $("editNote").value.trim(),
    geo: resolvedEditGeo
  };

  try {
    await dbPut(updated);
    records[i] = updated;
    records.sort((a, b) => new Date(b.date) - new Date(a.date));
    $("editDialog").close();
    render();
  } catch (err) {
    alert("Změny se nepodařilo uložit.");
    console.error(err);
  }
});

async function renderMap() {
  if (!window.L) {
    $("map").innerHTML =
      '<div class="map-message">Mapová knihovna se nenačetla. Zkontroluj připojení k internetu.</div>';
    return;
  }

  if (!map) {
    map = L.map("map").setView([49.1951, 16.6068], 12);

    L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }
    ).addTo(map);
  }

  mapMarkers.forEach(m => m.remove());
  mapMarkers = [];

  for (const r of records) {
    if (!r.geo && r.place && !r._geocodeTried) {
      r._geocodeTried = true;
      const found = await resolvePlaceCoordinates(
        r.place,
        null,
        null
      );

      if (found) {
        r.geo = found;
        try {
          await dbPut(r);
        } catch (err) {
          console.warn(err);
        }
      }
    }
  }

  const located = records.filter(r =>
    r.geo &&
    Number.isFinite(Number(r.geo.lat)) &&
    Number.isFinite(Number(r.geo.lon))
  );

  located.forEach(r => {
    const marker = L.marker([
      r.geo.lat,
      r.geo.lon
    ]).addTo(map);

    marker.bindPopup(
      `<strong>${escapeHtml(r.number || "Bez čísla")} · ${escapeHtml(r.model || r.type)}</strong><br>${escapeHtml(r.place || "Místo neuvedeno")}<br>${escapeHtml(fmtDate(r.date))}`
    );

    mapMarkers.push(marker);
  });

  if (located.length) {
    const bounds = L.latLngBounds(
      located.map(r => [r.geo.lat, r.geo.lon])
    );

    map.fitBounds(bounds, {
      padding: [25, 25],
      maxZoom: 15
    });
  } else {
    map.setView([49.1951, 16.6068], 12);
  }

  setTimeout(() => map.invalidateSize(), 80);
}

// START APLIKACE
async function start() {
  try {
    if (!("indexedDB" in window)) {
      throw new Error("Prohlížeč nepodporuje IndexedDB.");
    }

    if (!sb) {
      throw new Error("Supabase se nenačetl. Obnov stránku.");
    }

    db = await openDatabase();
    await migrateLegacyRecords();

    const { data } = await sb.auth.getSession();
    authUser = data.session?.user || null;

    if (authUser) {
      await enterApp();
    } else {
      showAuth();
    }
  } catch (err) {
    console.error("Inicializace:", err);
    showAuth(
      "Aplikaci se nepodařilo spustit: " +
      (err.message || "chyba")
    );
  }
}

sb.auth.onAuthStateChange(async (_event, session) => {
  if (session?.user && !authUser) {
    authUser = session.user;

    try {
      await enterApp();
    } catch (e) {
      console.error(e);
    }
  } else if (!session) {
    authUser = null;
    cloudReady = false;
    records = [];
    showAuth();
  }
});

start();

if (
  "serviceWorker" in navigator &&
  location.protocol.startsWith("http")
) {
  navigator.serviceWorker.register("./sw.js")
    .catch(err => console.error("Service Worker:", err));
}
