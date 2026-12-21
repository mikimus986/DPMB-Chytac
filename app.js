
// DPMB Chytač – místní sbírka, veřejné sdílení, profil a rozpoznávání vozidel.
const DB_NAME = "dpmb_chytac_db";
const DB_VERSION = 1;
const STORE = "records";
const LEGACY_KEY = "dpmb_chytac_records_v1";
const USER_KEY = "dpmb_chytac_username_v1";
const PROFILE_KEY = "dpmb_chytac_profile_v1";
const WORKER_URL = String(window.DPMB_WORKER_URL || "").replace(/\/+$/, "");

let records = [], photoData = "", geo = null, db, map, mapMarkers = [];
let editingId = null, editGeo = null;
let profile = {
  username: "",
  avatar: "🚎",
  color: "#a51f2b",
  accessory: "none"
};
const $ = id => document.getElementById(id);

const REWARDS = [
  { id: "basic", count: 0, name: "Základní avatar", icon: "🙂", description: "Dostupný od začátku." },
  { id: "cap", count: 10, name: "Dopravní čepice", icon: "🧢", description: "Za 10 různých vozidel." },
  { id: "uniform", count: 25, name: "Řidičská uniforma", icon: "👔", description: "Za 25 různých vozidel." },
  { id: "gold", count: 45, name: "Zlatý odznak", icon: "🏅", description: "Za 45 různých vozidel." },
  { id: "dp", count: 70, name: "Speciální DP oděv", icon: "🚍", description: "Za 70 různých vozidel." },
  { id: "legend", count: 100, name: "Legendární doplněk", icon: "⭐", description: "Za 100 různých vozidel." }
];

const AVATARS = ["🚋", "🚎", "🚌", "🚍", "🚉", "🚦", "🚏", "🚲"];

const ACCESSORY_ICONS = {
  none: "",
  cap: "🧢",
  uniform: "👔",
  gold: "🏅",
  dp: "🚍",
  legend: "⭐"
};

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    profile = { ...profile, ...saved };
  } catch {}

  profile.username = localStorage.getItem(USER_KEY) || profile.username || "";

  if (!AVATARS.includes(profile.avatar)) profile.avatar = "🚎";
  if (!/^#[0-9a-f]{6}$/i.test(profile.color)) profile.color = "#a51f2b";
  if (!ACCESSORY_ICONS.hasOwnProperty(profile.accessory)) profile.accessory = "none";
}

function saveProfile() {
  localStorage.setItem(USER_KEY, profile.username);
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbGetAll() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly")
      .objectStore(STORE).getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function dbPut(item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(item);

    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function dbDelete(id) {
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
  $("accountName").textContent = profile.username || "Hráč";
}

$("setupForm").addEventListener("submit", async event => {
  event.preventDefault();

  const username = $("setupUsername").value.trim();

  if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
    $("authStatus").textContent =
      "Jméno musí mít 3–24 znaků: písmena bez diakritiky, čísla nebo podtržítko.";
    return;
  }

  profile.username = username;
  saveProfile();
  showApp();

  records = await dbGetAll();
  records.sort((a, b) => new Date(b.date) - new Date(a.date));

  render();
});

$("profileTopBtn").onclick = () => showView("profileView");

function uniqueVehicleCount() {
  return new Set(
    records
      .map(record => String(record.number || "").trim().toLowerCase())
      .filter(Boolean)
  ).size;
}

function unlockedRewards() {
  const count = uniqueVehicleCount();
  return REWARDS.filter(reward => reward.count <= count);
}

function renderAvatar() {
  const icon = $("avatarIcon");
  const accessory = $("avatarAccessoryPreview");
  const preview = $("avatarPreview");

  if (!icon || !accessory || !preview) return;

  icon.textContent = profile.avatar;
  accessory.textContent = ACCESSORY_ICONS[profile.accessory] || "";
  preview.style.background = profile.color;
  $("accountName").textContent = profile.username || "Hráč";
}

function renderProfile() {
  const count = uniqueVehicleCount();
  const unlocked = unlockedRewards();

  $("profileVehicleCount").textContent = count;
  $("accountNameProfile").textContent = profile.username || "Tvůj profil";

  $("nextRewardText").textContent = count >= 100
    ? "Máš odemčené všechny kosmetické odměny!"
    : `Další odměna: ${REWARDS.find(r => r.count > count)?.name || "—"} (${REWARDS.find(r => r.count > count)?.count || 0} vozidel)`;

  const accessorySelect = $("avatarAccessory");
  const current = profile.accessory;

  accessorySelect.innerHTML = '<option value="none">Bez doplňku</option>';

  unlocked.filter(r => r.id !== "basic").forEach(reward => {
    const option = document.createElement("option");
    option.value = reward.id;
    option.textContent = `${reward.icon} ${reward.name}`;
    accessorySelect.appendChild(option);
  });

  accessorySelect.value = unlocked.some(r => r.id === current) ? current : "none";

  $("profileUsername").value = profile.username;
  $("avatarStyle").value = profile.avatar;
  $("avatarColor").value = profile.color;
  $("avatarAccessory").value = accessorySelect.value;

  const rewardList = $("rewardList");
  rewardList.innerHTML = "";

  REWARDS.forEach(reward => {
    const isUnlocked = count >= reward.count;
    const row = document.createElement("div");

    row.className = `reward-row${isUnlocked ? " unlocked" : " locked"}`;

    row.innerHTML = `
      <span class="reward-icon">${reward.icon}</span>
      <span class="reward-copy">
        <strong>${reward.name}</strong>
        <small>${reward.count === 0 ? "Od začátku" : `${reward.count} různých vozidel`} · ${reward.description}</small>
      </span>
      <span class="reward-state">${isUnlocked ? "Odemčeno ✓" : "🔒"}</span>
    `;

    rewardList.appendChild(row);
  });

  renderAvatar();
}

["avatarStyle", "avatarColor", "avatarAccessory"].forEach(id => {
  $(id).addEventListener("change", () => {
    profile.avatar = $("avatarStyle").value;
    profile.color = $("avatarColor").value;
    profile.accessory = $("avatarAccessory").value;
    renderAvatar();
  });
});

$("profileForm").addEventListener("submit", event => {
  event.preventDefault();

  const username = $("profileUsername").value.trim();

  if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
    alert("Uživatelské jméno musí mít 3–24 znaků: písmena bez diakritiky, čísla nebo podtržítko.");
    return;
  }

  profile.username = username;
  profile.avatar = $("avatarStyle").value;
  profile.color = $("avatarColor").value;
  profile.accessory = $("avatarAccessory").value;

  saveProfile();
  renderProfile();

  alert("Profil byl uložen v tomto zařízení.");
});

async function workerRequest(path, options = {}) {
  if (!WORKER_URL) {
    throw new Error("Není nastavená adresa Cloudflare Workeru.");
  }

  const response = await fetch(`${WORKER_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || `Server vrátil chybu ${response.status}.`);
  }

  return payload;
}

async function publishSighting(item) {
  return workerRequest("/public-sightings", {
    method: "POST",
    body: JSON.stringify({
      username: profile.username,
      avatar: profile.avatar,
      avatar_color: profile.color,
      accessory: profile.accessory,
      vehicle_type: item.type,
      model: item.model,
      fleet_number: item.number,
      place: item.place,
      spotted_on: item.date
    })
  });
}

function renderPublicResults(items) {
  const target = $("publicResults");
  target.innerHTML = "";

  if (!items.length) {
    target.className = "record-list empty";
    target.textContent = "Nic jsme nenašli. Zkus jiné hledání.";
    return;
  }

  target.className = "record-list";

  items.forEach(item => {
    const row = document.createElement("article");
    row.className = "public-record";

    const color = /^#[0-9a-f]{6}$/i.test(item.avatar_color || "")
      ? item.avatar_color
      : "#a51f2b";

    const avatar = AVATARS.includes(item.avatar) ? item.avatar : "🚎";
    const accessory = ACCESSORY_ICONS[item.accessory] || "";

    const date = item.spotted_on
      ? new Date(item.spotted_on).toLocaleDateString("cs-CZ")
      : "";

    row.innerHTML = `
      <div class="public-player-avatar" style="background:${color}">
        <span>${avatar}</span>
        <small>${accessory}</small>
      </div>
      <div class="record-info">
        <strong>${escapeHtml(item.fleet_number || "Bez čísla")} · ${escapeHtml(item.model || "Model neuveden")}</strong>
        <small>${escapeHtml(item.vehicle_type || "Typ neuveden")} · ${escapeHtml(date)}</small>
        <small>${escapeHtml(item.place || "Místo neuvedeno")}</small>
        <p>Hráč: <strong>${escapeHtml(item.username || "Neznámý")}</strong></p>
      </div>
    `;

    target.appendChild(row);
  });
}

$("publicSearchForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("publicSearchButton");
  button.disabled = true;

  $("publicResults").className = "record-list empty";
  $("publicResults").textContent = "Vyhledávám veřejná spatření…";

  try {
    const query = $("publicSearchInput").value.trim();

    const result = await workerRequest(
      `/public-sightings?q=${encodeURIComponent(query)}`
    );

    renderPublicResults(result.results || []);
  } catch (error) {
    $("publicResults").className = "record-list empty";
    $("publicResults").textContent =
      `${error.message} Zkontroluj připojení k internetu.`;
  } finally {
    button.disabled = false;
  }
});

function showView(id) {
  document.querySelectorAll(".view").forEach(view =>
    view.classList.toggle("active", view.id === id)
  );

  document.querySelectorAll(".nav-item").forEach(button =>
    button.classList.toggle("active", button.dataset.view === id)
  );

  window.scrollTo({ top: 0, behavior: "smooth" });

  if (id === "mapView") setTimeout(renderMap, 100);
  if (id === "profileView") renderProfile();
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

      if (!ctx) {
        return reject(new Error("Nelze zpracovat fotografii."));
      }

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

let mobileNetModel = null;
let modelLoading = null;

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

  const tram = find([
    /streetcar/,
    /tramcar/,
    /tramway/
  ]);

  const trolley = find([
    /trolleybus/,
    /trolley bus/
  ]);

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

/*
 * Připraví několik variant fotografie pro OCR.
 * Zvětšení a úprava kontrastu mohou pomoci při čtení
 * malých evidenčních čísel.
 */
async function createOCRVariants(dataUrl) {
  const img = new Image();

  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = dataUrl;
  });

  const scale = Math.min(
    2.5,
    2400 / Math.max(img.width, img.height)
  );

  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const originalCanvas = document.createElement("canvas");
  originalCanvas.width = width;
  originalCanvas.height = height;

  const originalCtx = originalCanvas.getContext("2d", {
    willReadFrequently: true
  });

  if (!originalCtx) {
    throw new Error("Nelze připravit fotografii pro OCR.");
  }

  originalCtx.drawImage(img, 0, 0, width, height);

  const original = originalCanvas.toDataURL("image/png");

  const imageData = originalCtx.getImageData(
    0,
    0,
    width,
    height
  );

  const grayCanvas = document.createElement("canvas");
  grayCanvas.width = width;
  grayCanvas.height = height;

  const grayCtx = grayCanvas.getContext("2d", {
    willReadFrequently: true
  });

  const grayData = grayCtx.createImageData(width, height);

  const thresholdCanvas = document.createElement("canvas");
  thresholdCanvas.width = width;
  thresholdCanvas.height = height;

  const thresholdCtx = thresholdCanvas.getContext("2d", {
    willReadFrequently: true
  });

  const thresholdData = thresholdCtx.createImageData(width, height);

  for (let i = 0; i < imageData.data.length; i += 4) {
    const r = imageData.data[i];
    const g = imageData.data[i + 1];
    const b = imageData.data[i + 2];

    const gray = Math.round(
      0.299 * r + 0.587 * g + 0.114 * b
    );

    const contrast = Math.max(
      0,
      Math.min(255, (gray - 128) * 1.7 + 128)
    );

    grayData.data[i] = contrast;
    grayData.data[i + 1] = contrast;
    grayData.data[i + 2] = contrast;
    grayData.data[i + 3] = 255;

    const value = gray > 155 ? 255 : 0;

    thresholdData.data[i] = value;
    thresholdData.data[i + 1] = value;
    thresholdData.data[i + 2] = value;
    thresholdData.data[i + 3] = 255;
  }

  grayCtx.putImageData(grayData, 0, 0);
  thresholdCtx.putImageData(thresholdData, 0, 0);

  return [
    original,
    grayCanvas.toDataURL("image/png"),
    thresholdCanvas.toDataURL("image/png")
  ];
}

/*
 * Evidenční čísla DPMB:
 * přesně čtyři číslice, první číslice 1 až 7.
 *
 * OCR musí stejné číslo najít alespoň ve dvou
 * variantách fotografie. Jinak číslo nepředvyplní.
 */
async function readFleetNumber(dataUrl) {
  if (!window.Tesseract) {
    throw new Error("OCR knihovna není dostupná.");
  }

  const variants = await createOCRVariants(dataUrl);
  const counts = new Map();

  for (let i = 0; i < variants.length; i++) {
    $("recognitionStatus").textContent =
      `Analyzuji evidenční číslo... varianta ${i + 1}/${variants.length}`;

    const result = await Tesseract.recognize(
      variants[i],
      "eng",
      {
        logger: m => {
          if (m.status === "recognizing text") {
            $("recognitionStatus").textContent =
              `Analyzuji evidenční číslo... ${Math.round(
                (m.progress || 0) * 100
              )} %`;
          }
        }
      }
    );

    const text = result.data?.text || "";

    const candidates = new Set(
      [...text.matchAll(/(?:^|\D)([1-7]\d{3})(?!\d)/g)]
        .map(match => match[1])
    );

    candidates.forEach(number => {
      counts.set(number, (counts.get(number) || 0) + 1);
    });
  }

  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1]);

  if (!ranked.length) return "";

  const best = ranked[0];
  const second = ranked[1];

  // Jedno nalezení nestačí – OCR by mohlo zaměnit číslo linky.
  if (best[1] < 2) return "";

  // Při nerozhodném výsledku raději číslo nevyplňujeme.
  if (second && best[1] === second[1]) return "";

  return best[0];
}

async function analyzeVehicle(dataUrl) {
  const status = $("recognitionStatus");

  status.textContent = "Analyzuji fotografii…";

  let aiResult = null;
  let aiError = "";

  try {
    const payload = await workerRequest("/analyze", {
      method: "POST",
      body: JSON.stringify({ image: dataUrl })
    });

    aiResult = payload.result || null;
  } catch (error) {
    aiError = error.message || "AI analýza není dostupná.";
    console.warn("AI analýza:", error);
  }

  if (aiResult) {
    const type = [
      "Tramvaj",
      "Trolejbus",
      "Autobus"
    ].includes(aiResult.vehicle_type)
      ? aiResult.vehicle_type
      : "";

    const confidence = Number(aiResult.confidence) || 0;
    const numberConfidence =
      Number(aiResult.fleet_number_confidence) || 0;

    const fleetNumber = String(
      aiResult.fleet_number || ""
    ).trim();

    const model = [
      aiResult.manufacturer,
      aiResult.model
    ].filter(Boolean).join(" ").trim();

    const notes = [];

    if (Number(aiResult.reference_images_used) > 0) {
      notes.push(
        `AI porovnala vozidlo s ${Number(aiResult.reference_images_used)} referenčními fotografiemi z katalogu.`
      );
    } else {
      notes.push(
        "Katalog zatím neobsahuje přidané referenční fotografie modelů."
      );
    }

    if (type && confidence >= 0.35) {
      $("vehicleType").value = type;

      notes.push(
        `Typ: ${type} (jistota AI ${Math.round(confidence * 100)} %).`
      );
    } else {
      notes.push(
        "Typ vozidla není dostatečně jistý – vyber ho ručně."
      );
    }

    const catalogMatch = aiResult.catalog_match;

    if (
      catalogMatch?.match_type === "fleet_number" &&
      catalogMatch.vehicle
    ) {
      const verified = catalogMatch.vehicle;

      const verifiedModel = [
        verified.manufacturer,
        verified.model
      ].filter(Boolean).join(" ").trim();

      if (verifiedModel) {
        $("model").value = verifiedModel;
      }

      if (/^[1-7]\d{3}$/.test(String(verified.fleet_number || ""))) {
        $("fleetNumber").value = verified.fleet_number;
      }

      notes.push(
        `Katalog DPMB: nalezena přesná shoda evidenčního čísla ${verified.fleet_number} (${verifiedModel}).`
      );
    } else if (
      catalogMatch?.match_type === "model" &&
      catalogMatch.vehicle
    ) {
      const verified = catalogMatch.vehicle;

      const verifiedModel = [
        verified.manufacturer,
        verified.model
      ].filter(Boolean).join(" ").trim();

      if (verifiedModel && !$("model").value.trim()) {
        $("model").value = verifiedModel;
      }

      notes.push(
        `Katalog DPMB: model odpovídá řadě ${verifiedModel}; evidenční číslo tím ale není ověřeno.`
      );
    } else if (
      catalogMatch?.match_type === "model_candidates"
    ) {
      notes.push(
        "Katalog DPMB: nalezeno více podobných modelů, vyber správný ručně."
      );
    } else if (aiResult.catalog_status === "not_found") {
      notes.push(
        "Katalog DPMB: pro rozpoznaný model/číslo nebyla nalezena shoda. Údaj zůstává neověřený."
      );
    } else if (aiResult.catalog_status === "unavailable") {
      notes.push(
        "Katalog DPMB nebyl dostupný; výsledek nebylo možné porovnat."
      );
    }

    if (model && confidence >= 0.45 && !$("model").value.trim()) {
      $("model").value = model;
      notes.push(`Možný model: ${model}.`);
    }

    if (
      fleetNumber &&
      numberConfidence >= 0.65 &&
      /^[1-7]\d{3}$/.test(fleetNumber)
    ) {
      $("fleetNumber").value = fleetNumber;

      notes.push(
        `Možné evidenční číslo: ${fleetNumber} – ověř ho na fotografii.`
      );
    } else {
      notes.push(
        "Evidenční číslo nebylo přečteno s dostatečnou jistotou – zadej ho ručně."
      );
    }

    if (aiResult.visible_evidence) {
      notes.push(
        `Viditelné znaky: ${String(aiResult.visible_evidence).slice(0, 240)}`
      );
    }

    notes.push(
      "AI může chybovat. Před uložením zkontroluj všechny navržené údaje."
    );

    status.textContent = notes.join(" ");
    return;
  }

  // Záložní rozpoznávání v prohlížeči.
  status.textContent =
    "AI není dostupná, zkouším místní rozpoznávání…";

  const results = await Promise.allSettled([
    recognizeType(dataUrl),
    readFleetNumber(dataUrl)
  ]);

  const typeResult =
    results[0].status === "fulfilled"
      ? results[0].value
      : null;

  const numberResult =
    results[1].status === "fulfilled"
      ? results[1].value
      : "";

  const notes = [];

  if (typeResult?.type) {
    $("vehicleType").value = typeResult.type;

    notes.push(
      `Typ: ${typeResult.type} (orientační shoda ${Math.round(typeResult.confidence * 100)} %).`
    );
  } else {
    notes.push(
      "Typ se nepodařilo určit – vyber ho ručně."
    );
  }

  if (/^[1-7]\d{3}$/.test(numberResult)) {
    $("fleetNumber").value = numberResult;

    notes.push(
      `Možné evidenční číslo: ${numberResult} – ověř ho na fotografii.`
    );
  } else {
    $("fleetNumber").value = "";

    notes.push(
      "Evidenční číslo se nepodařilo spolehlivě přečíst – zadej ho ručně."
    );
  }

  if (aiError) {
    notes.push("Pokročilá AI analýza nebyla dostupná.");
  }

  notes.push(
    "Místní model není natrénovaný na vozidla DPMB; výsledek vždy zkontroluj."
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
    {
      enableHighAccuracy: true,
      timeout: 12000
    }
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
  const unique = uniqueVehicleCount();

  $("totalCount").textContent = records.length;
  $("uniqueCount").textContent = unique;
  $("statsUnique").textContent = unique;

  $("tramCount").textContent =
    records.filter(r => r.type === "Tramvaj").length;

  $("trolleyCount").textContent =
    records.filter(r => r.type === "Trolejbus").length;

  $("busCount").textContent =
    records.filter(r => r.type === "Autobus").length;

  renderProfile();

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
      headers: {
        "Accept": "application/json"
      }
    });

    if (!response.ok) {
      throw new Error("Místo se nepodařilo vyhledat na mapě.");
    }

    return response.json();
  };

  let results = await search(q + ", Brno, Czechia");

  if (!results.length) {
    results = await search(q + ", Czechia");
  }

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
    statusEl.textContent =
      `Hledám místo „${place}“ na mapě…`;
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

    let publicMessage = "";

    if ($("publishRecord").checked) {
      try {
        const published = await publishSighting(item);

        item.publicId = published.result?.id || null;

        await dbPut(item);

        publicMessage =
          " Záznam byl také zveřejněn ve vyhledávání ostatních hráčů.";
      } catch (shareError) {
        console.warn("Veřejné sdílení:", shareError);

        publicMessage =
          " Záznam je uložen soukromě, ale zveřejnění se nepodařilo: " +
          shareError.message;
      }
    }

    e.target.reset();

    photoData = "";
    geo = null;

    $("photoPreview").hidden = true;
    $("photoPreview").removeAttribute("src");

    $("photoLabel").textContent =
      "Vyfotit nebo vybrat fotografii";

    $("recognitionStatus").textContent =
      "Po výběru fotografie se zobrazí průběh analýzy.";

    $("locationStatus").textContent = (place
      ? (
          resolvedGeo
            ? "Místo bylo nalezeno a přidáno na mapu."
            : "Záznam uložen. Místo se nepodařilo najít na mapě."
        )
      : "Poloha je dobrovolná.") + publicMessage;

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

  $("editGeoStatus").textContent =
    "GPS poloha byla odebrána.";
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

    records.sort((a, b) =>
      new Date(b.date) - new Date(a.date)
    );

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
    map = L.map("map").setView(
      [49.1951, 16.6068],
      12
    );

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

// START APLIKACE – bez registrace a bez přihlašování.
async function start() {
  try {
    if (!("indexedDB" in window)) {
      throw new Error(
        "Prohlížeč nepodporuje místní ukládání IndexedDB."
      );
    }

    loadProfile();

    db = await openDatabase();

    await migrateLegacyRecords();

    records = await dbGetAll();

    records.sort((a, b) =>
      new Date(b.date) - new Date(a.date)
    );

    if (profile.username) {
      showApp();
      render();
    } else {
      showAuth();
    }
  } catch (error) {
    console.error("Inicializace:", error);

    showAuth(
      "Aplikaci se nepodařilo spustit: " +
      (error.message || "chyba")
    );
  }
}

start();

if (
  "serviceWorker" in navigator &&
  location.protocol.startsWith("http")
) {
  navigator.serviceWorker.register("./sw.js")
    .catch(error =>
      console.error("Service Worker:", error)
    );
}
