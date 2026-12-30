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

const AVATAR_FRAMES = [
  { id: "silver", name: "Stříbrný", color: "#c0c0c0" },
  { id: "gold", name: "Zlatý", color: "#d8ad55" },
  { id: "blue", name: "Modrý", color: "#2878c8" },
  { id: "green", name: "Zelený", color: "#369653" },
  { id: "red", name: "Červený", color: "#d63838" },
  { id: "brown", name: "Hnědý", color: "#895b3c" },
  { id: "purple", name: "Fialový", color: "#8752c7" },
  { id: "dark_blue", name: "Tmavě modrý", color: "#183b70" },
  { id: "pink", name: "Růžový", color: "#e879ad" },
  { id: "black", name: "Černý", color: "#242424" },
  { id: "orange", name: "Oranžový", color: "#e8872c" },
  { id: "yellow", name: "Žlutý", color: "#f0d43a" },
  { id: "dark_yellow", name: "Tmavě žlutý", color: "#b69a16" },
  { id: "cyan", name: "Azurový", color: "#24b8c5" },
  { id: "burgundy", name: "Vínový", color: "#781f3b" },
  { id: "sor_ns18_event", name: "ČervenoBílý", color: "#ff0000", eventOnly: true }
];
const WEEKLY_MEDAL_ID = "weekly_medal";

const ACCESSORY_ICONS = {
  none: "", cap: "🧢", uniform: "👔", gold: "🏅", dp: "🚍", legend: "⭐",
  special_1823: "📱", special_1723_flag: "🚩", special_1723_white: "🏳", special_1018: "🎉",
  weekly_medal: "🎖"
};

// Speciální odměny za vyfocení konkrétních vozů.
// U vozidla 1723 jsou vlajky dvě samostatně vybíratelné odměny.
const SPECIAL_VEHICLE_REWARDS = [
  { number: "1823", id: "special_1823", name: "📱" },
  { number: "1723", id: "special_1723_flag", name: "🚩" },
  { number: "1723", id: "special_1723_white", name: "🏳" },
  { number: "1018", id: "special_1018", name: "🎉" }
];

function loadProfile() {
  let migrated = false;
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    profile = { ...profile, ...saved };
  } catch {}

  profile.username = localStorage.getItem(USER_KEY) || profile.username || "";

  if (!AVATARS.includes(profile.avatar)) profile.avatar = "🚎";
  if (!/^#[0-9a-f]{6}$/i.test(profile.color)) profile.color = "#a51f2b";
  if (!Object.prototype.hasOwnProperty.call(ACCESSORY_ICONS, profile.accessory)) {
    profile.accessory = "none";
  }
  if (!Array.isArray(profile.specialRewards)) profile.specialRewards = [];
  if (!Array.isArray(profile.frameRewards)) {
    profile.frameRewards = ["silver"];
    migrated = true;
  }
  if (!profile.frameRewards.includes("silver")) {
    profile.frameRewards.unshift("silver");
    migrated = true;
  }
  profile.frameRewards = [...new Set(profile.frameRewards)].filter(id =>
    AVATAR_FRAMES.some(frame => frame.id === id)
  );
  if (!AVATAR_FRAMES.some(frame => frame.id === profile.avatarFrame && profile.frameRewards.includes(frame.id))) {
    profile.avatarFrame = "silver";
    migrated = true;
  }

  // Starý společný doplněk 1723 odstraníme. Nové samostatné odměny 🚩 a 🏳
  // zůstávají nedotčené; starý záznam už se nikomu nepřevádí.
  const filteredRewards = profile.specialRewards.filter(id => id !== "special_1723");
  if (filteredRewards.length !== profile.specialRewards.length) {
    profile.specialRewards = filteredRewards;
    migrated = true;
  }
  if (profile.accessory === "special_1723") {
    profile.accessory = "none";
    migrated = true;
  }

  const before = JSON.stringify(profile.specialRewards);
  profile.specialRewards = [...new Set(profile.specialRewards)].filter(id =>
    SPECIAL_VEHICLE_REWARDS.some(reward => reward.id === id) || id === WEEKLY_MEDAL_ID
  );
  if (before !== JSON.stringify(profile.specialRewards)) migrated = true;

  if (migrated) saveProfile();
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
  if ($("startupView")) $("startupView").hidden = true;
  $("authView").hidden = false;
  $("topbar").hidden = true;
  $("appMain").hidden = true;
  $("bottomNav").hidden = true;
  $("authStatus").textContent = message;
}

function showApp() {
  if ($("startupView")) $("startupView").hidden = true;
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

function unlockedAccessoryIds() {
  return [...unlockedRewards().map(reward => reward.id), ...(profile.specialRewards || [])];
}

function grantSpecialVehicleReward(item) {
  // Odměna náleží pouze za záznam s přiloženou fotografií.
  if (
    !item ||
    typeof item.photo !== "string" ||
    !item.photo.startsWith("data:image/")
  ) {
    return "";
  }

  const number = String(item.number || "").replace(/\D/g, "");
  const rewards = SPECIAL_VEHICLE_REWARDS.filter(entry => entry.number === number);
  if (!rewards.length) return "";

  if (!Array.isArray(profile.specialRewards)) profile.specialRewards = [];

  // Každý doplněk se odemyká samostatně a pouze jednou.
  const newlyUnlocked = rewards.filter(reward =>
    !profile.specialRewards.includes(reward.id)
  );
  if (!newlyUnlocked.length) return "";

  profile.specialRewards.push(...newlyUnlocked.map(reward => reward.id));

  try {
    saveProfile();
  } catch (error) {
    profile.specialRewards = profile.specialRewards.filter(
      id => !newlyUnlocked.some(reward => reward.id === id)
    );
    throw error;
  }

  const names = newlyUnlocked.map(reward => reward.name);
  const wording = names.length > 1
    ? `kosmetické doplňky: ${names.join(" a ")}`
    : `kosmetický doplněk: ${names[0]}`;

  return `Za vyfocení speciálního vozidla získáváte ${wording}.`;
}

function renderAvatar() {
  const icon = $("avatarIcon");
  const accessory = $("avatarAccessoryPreview");
  const preview = $("avatarPreview");

  if (!icon || !accessory || !preview) return;

  icon.textContent = profile.avatar;
  accessory.textContent = ACCESSORY_ICONS[profile.accessory] || "";
  preview.style.background = profile.color;
  const frame = AVATAR_FRAMES.find(item => item.id === profile.avatarFrame) || AVATAR_FRAMES[0];
  if (frame.id === "sor_ns18_event") {
    preview.style.border = "5px solid transparent";
    preview.style.borderImage = "none";
    preview.style.background = `linear-gradient(${profile.color}, ${profile.color}) padding-box, repeating-conic-gradient(#ff0000 0deg 45deg, #d6d6d6 45deg 90deg) border-box`;
    preview.style.boxShadow = "inset 0 -7px 0 #00000012, 0 0 0 2px #77777733";
  } else {
    preview.style.borderImage = "none";
    preview.style.border = `5px solid ${frame.color}`;
    preview.style.background = profile.color;
    preview.style.boxShadow = `inset 0 -7px 0 #00000012, 0 0 0 2px ${frame.color}33`;
  }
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

  // Všechny odemčené doplňky, včetně týdenní medaile, patří do jednoho výběru.
  accessorySelect.innerHTML = '<option value="none">Bez doplňku</option>';

  unlocked.filter(r => r.id !== "basic").forEach(reward => {
    const option = document.createElement("option");
    option.value = reward.id;
    option.textContent = `${reward.icon} ${reward.name}`;
    accessorySelect.appendChild(option);
  });

  SPECIAL_VEHICLE_REWARDS.filter(reward => profile.specialRewards.includes(reward.id))
    .forEach(reward => {
      const option = document.createElement("option");
      option.value = reward.id;
      option.textContent = reward.name;
      accessorySelect.appendChild(option);
    });

  if (profile.specialRewards.includes(WEEKLY_MEDAL_ID)) {
    const option = document.createElement("option");
    option.value = WEEKLY_MEDAL_ID;
    option.textContent = "🎖 Týdenní medaile";
    accessorySelect.appendChild(option);
  }

  accessorySelect.value = unlockedAccessoryIds().includes(current) ? current : "none";
  $("profileUsername").value = profile.username;
  $("avatarStyle").value = profile.avatar;
  $("avatarColor").value = profile.color;
  $("avatarAccessory").value = accessorySelect.value;

  const frameSelect = $("avatarFrame");
  if (frameSelect) {
    frameSelect.innerHTML = "";
    AVATAR_FRAMES.filter(frame => profile.frameRewards.includes(frame.id)).forEach(frame => {
      const option = document.createElement("option");
      option.value = frame.id;
      option.textContent = frame.name + " rámeček";
      frameSelect.appendChild(option);
    });
    frameSelect.value = profile.frameRewards.includes(profile.avatarFrame) ? profile.avatarFrame : "silver";
    $("avatarFrame").value = frameSelect.value;
  }

  const frameList = $("frameRewardList");
  if (frameList) {
    frameList.innerHTML = "";
    AVATAR_FRAMES.forEach(frame => {
      const owned = profile.frameRewards.includes(frame.id);
      const row = document.createElement("div");
      row.className = `reward-row${owned ? " unlocked" : " locked"}`;
      row.innerHTML = `
        <span class="reward-icon" style="border:4px solid ${frame.eventOnly ? "transparent" : frame.color};${frame.eventOnly ? "background:linear-gradient(#fff,#fff) padding-box,repeating-conic-gradient(#ff0000 0deg 45deg,#d6d6d6 45deg 90deg) border-box;" : "background:#fff;"}border-radius:50%"></span>
        <span class="reward-copy"><strong>${frame.name} rámeček</strong>
          <small>${frame.id === "silver" ? "Dostupný od začátku" : frame.eventOnly ? "Speciální odměna připravovaného eventu SOR NS 18 – zatím nelze získat" : "Za splnění všech 3 týdenních výzev"}</small>
        </span>
        <span class="reward-state">${owned ? "Odemčeno ✓" : "🔒"}</span>`;
      frameList.appendChild(row);
    });
  }

  const rewardList = $("rewardList");
  rewardList.innerHTML = "";

  REWARDS.forEach(reward => {
    const isUnlocked = count >= reward.count;
    const row = document.createElement("div");
    row.className = `reward-row${isUnlocked ? " unlocked" : " locked"}`;
    row.innerHTML = `
      <span class="reward-icon">${reward.icon}</span>
      <span class="reward-copy"><strong>${reward.name}</strong>
        <small>${reward.count === 0 ? "Od začátku" : `${reward.count} různých vozidel`} · ${reward.description}</small>
      </span>
      <span class="reward-state">${isUnlocked ? "Odemčeno ✓" : "🔒"}</span>`;
    rewardList.appendChild(row);
  });

  SPECIAL_VEHICLE_REWARDS.forEach(reward => {
    const isUnlocked = profile.specialRewards.includes(reward.id);
    const row = document.createElement("div");
    row.className = `reward-row${isUnlocked ? " unlocked" : " locked"}`;
    row.innerHTML = `
      <span class="reward-icon">${reward.name}</span>
      <span class="reward-copy"><strong>Speciální vozidlo ${reward.number}</strong>
        <small>Za vyfocení vozidla ev. č. ${reward.number}</small>
      </span>
      <span class="reward-state">${isUnlocked ? "Odemčeno ✓" : "🔒"}</span>`;
    rewardList.appendChild(row);
  });

  const medalOwned = profile.specialRewards.includes(WEEKLY_MEDAL_ID);
  const medal = document.createElement("div");
  medal.className = `reward-row${medalOwned ? " unlocked" : " locked"}`;
  medal.innerHTML = `<span class="reward-icon">🎖</span><span class="reward-copy"><strong>Týdenní medaile</strong><small>Za splnění všech výzev po získání všech barevných rámečků</small></span><span class="reward-state">${medalOwned ? "Odemčeno ✓" : "🔒"}</span>`;
  rewardList.appendChild(medal);

  renderAvatar();
}

["avatarStyle", "avatarColor", "avatarAccessory", "avatarFrame"].forEach(id => {
  $(id).addEventListener("change", () => {
    profile.avatar = $("avatarStyle").value;
    profile.color = $("avatarColor").value;
    profile.accessory = $("avatarAccessory").value;
    profile.avatarFrame = $("avatarFrame").value || "silver";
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
  profile.avatarFrame = $("avatarFrame").value || "silver";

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

/*
 * KATALOG VOZIDEL
 * Načítá se pouze jednou a následně se používá z cache.
 * Podporuje několik běžných podob odpovědi Workeru.
 */
let vehicleCatalogCache = null;
let vehicleCatalogLoading = null;
let vehicleCatalogMessage = "";


function extractCatalogArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  const candidates = [
    payload.results,
    payload.vehicles,
    payload.data,
    payload.catalog,
    payload.items
  ];

  return candidates.find(Array.isArray) || [];
}

function catalogField(vehicle, names) {
  for (const name of names) {
    const value = vehicle?.[name];

    if (value !== undefined && value !== null && String(value).trim()) {
      return String(value).trim();
    }
  }

  return "";
}

function normalizeCatalogVehicle(vehicle) {
  if (!vehicle || typeof vehicle !== "object") return null;

  return {
    raw: vehicle,
    fleet_number: catalogField(vehicle, [
      "fleet_number",
      "fleetNumber",
      "number",
      "evidencni_cislo",
      "evidenční_číslo"
    ]),
    vehicle_type: catalogField(vehicle, [
      "vehicle_type",
      "type",
      "vehicleType",
      "typ"
    ]),
    manufacturer: catalogField(vehicle, [
      "manufacturer",
      "brand",
      "make",
      "vyrobce",
      "výrobce"
    ]),
    model: catalogField(vehicle, [
      "model",
      "vehicle_model",
      "vehicleModel"
    ])
  };
}

async function getVehicleCatalog(forceReload = false) {
  if (forceReload) {
    vehicleCatalogCache = null;
  }

  if (vehicleCatalogCache) return vehicleCatalogCache;
  if (vehicleCatalogLoading) return vehicleCatalogLoading;

  // GitHubem spravovaný katalog je hlavním zdrojem modelů.
  // Pokud je soubor zatím prázdný, použije se dosavadní databázový katalog.
  const githubCatalog = Array.isArray(window.DPMB_VEHICLE_CATALOG)
    ? window.DPMB_VEHICLE_CATALOG
    : [];

  if (githubCatalog.length) {
    vehicleCatalogCache = githubCatalog.map(normalizeCatalogVehicle).filter(Boolean);
    return Promise.resolve(vehicleCatalogCache);
  }

  vehicleCatalogLoading = workerRequest("/vehicle-catalog")
    .then(payload => {
      vehicleCatalogMessage = String(payload?.message || "");
      vehicleCatalogCache = extractCatalogArray(payload)
        .map(normalizeCatalogVehicle)
        .filter(Boolean);

      return vehicleCatalogCache;
    })
    .finally(() => {
      vehicleCatalogLoading = null;
    });

  return vehicleCatalogLoading;
}

function findVehicleByFleetNumber(catalog, number) {
  const normalized = String(number || "").trim();

  if (!/^[1-7]\d{3}$/.test(normalized)) return null;

  const matches = catalog.filter(vehicle =>
    vehicle.fleet_number === normalized
  );

  // Při více výsledcích se automaticky nevybírá.
  return matches.length === 1 ? matches[0] : null;
}

function normalizeVehicleType(type) {
  const value = String(type || "").trim().toLowerCase();

  if (["tramvaj", "tram", "tramcar"].includes(value)) return "Tramvaj";
  if (["trolejbus", "trolleybus", "trolley bus"].includes(value)) return "Trolejbus";
  if (["autobus", "bus"].includes(value)) return "Autobus";

  return "";
}

function catalogModelName(vehicle) {
  return [vehicle?.manufacturer, vehicle?.model]
    .filter(Boolean)
    .join(" ")
    .trim();
}

async function lookupCatalogByNumber(number) {
  if (!/^[1-7]\d{3}$/.test(String(number || "").trim())) {
    return { vehicle: null, error: "" };
  }

  try {
    const catalog = await getVehicleCatalog();
    return {
      vehicle: findVehicleByFleetNumber(catalog, number),
      error: ""
    };
  } catch (error) {
    console.warn("Načtení katalogu:", error);
    return {
      vehicle: null,
      error: error.message || "Katalog není dostupný."
    };
  }
}

/*
 * Nabídky v přidávacím formuláři.
 * Datalist nabízí ověřené katalogové hodnoty, ale ponechává ruční zadání.
 */
function refreshCatalogSuggestions() {
  const modelOptions = $("modelOptions");
  const numberOptions = $("fleetNumberOptions");
  const modelSelect = $("modelCatalogSelect");
  const catalogStatus = $("catalogStatus");
  const typeValue = normalizeVehicleType($("vehicleType")?.value);

  if (!modelOptions || !numberOptions) return;

  modelOptions.innerHTML = "";
  numberOptions.innerHTML = "";

  if (modelSelect) {
    modelSelect.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = typeValue
      ? "Vyber model z katalogu"
      : "Nejdřív vyber typ vozidla";
    modelSelect.appendChild(placeholder);
    modelSelect.disabled = !typeValue;
  }

  if (!Array.isArray(vehicleCatalogCache)) {
    if (catalogStatus) catalogStatus.textContent = "Katalog se načítá…";
    return;
  }

  if (!typeValue) {
    if (catalogStatus) catalogStatus.textContent = "Nejprve vyber typ vozidla.";
    return;
  }

  const typedVehicles = vehicleCatalogCache.filter(vehicle =>
    normalizeVehicleType(vehicle.vehicle_type) === typeValue
  );

  const models = [...new Set(
    typedVehicles.map(catalogModelName).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, "cs"));

  models.forEach(name => {
    const option = document.createElement("option");
    option.value = name;
    modelOptions.appendChild(option);

    if (modelSelect) {
      const selectOption = document.createElement("option");
      selectOption.value = name;
      selectOption.textContent = name;
      modelSelect.appendChild(selectOption);
    }
  });

  if (modelSelect) {
    const currentModel = String($("model")?.value || "").trim();
    modelSelect.value = models.includes(currentModel) ? currentModel : "";
  }

  if (catalogStatus) {
    if (models.length) {
      catalogStatus.textContent = `V katalogu je ${models.length} modelů pro typ ${typeValue}.`;
    } else {
      catalogStatus.textContent = vehicleCatalogMessage || `V katalogu zatím nejsou žádné modely pro typ ${typeValue}. Model můžeš zadat ručně.`;
    }
  }

  const selectedModel = String($("model")?.value || "")
    .trim().toLocaleLowerCase("cs");

  const numberVehicles = typedVehicles.filter(vehicle => {
    if (!vehicle.fleet_number || !/^[1-7]\d{3}$/.test(vehicle.fleet_number)) {
      return false;
    }

    if (!selectedModel) return true;
    return catalogModelName(vehicle).toLocaleLowerCase("cs") === selectedModel;
  });

  [...new Set(numberVehicles.map(vehicle => vehicle.fleet_number))]
    .sort((a, b) => a.localeCompare(b, "cs", { numeric: true }))
    .forEach(number => {
      const option = document.createElement("option");
      option.value = number;
      numberOptions.appendChild(option);
    });
}

async function loadCatalogSuggestions() {
  const catalogStatus = $("catalogStatus");
  if (catalogStatus) catalogStatus.textContent = "Načítám katalog vozidel…";

  try {
    await getVehicleCatalog();
        refreshCatalogSuggestions();
  } catch (error) {
    console.warn("Nabídky katalogu nejsou dostupné:", error);
    if (catalogStatus) {
      catalogStatus.textContent = `Katalog se nepodařilo načíst: ${error.message || "neznámá chyba"}. Model můžeš zadat ručně.`;
    }
  }
}

$("vehicleType").addEventListener("change", () => {
  $("model").value = "";
  $("fleetNumber").value = "";
  refreshCatalogSuggestions();
});

$("model").addEventListener("input", refreshCatalogSuggestions);

if ($("modelCatalogSelect")) {
  $("modelCatalogSelect").addEventListener("change", () => {
    const selected = $("modelCatalogSelect").value;
    if (selected) $("model").value = selected;
    refreshCatalogSuggestions();
  });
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

  if (id === "mapView") {
    // Leaflet musí dostat rozměry až poté, co se mapa zobrazí.
    requestAnimationFrame(() => {
      setTimeout(() => {
        renderMap().catch(error => {
          console.error("Zobrazení mapy:", error);
          const target = $("map");
          if (target) target.innerHTML = '<div class="map-message">Mapu se nepodařilo načíst. Zkontroluj připojení a zkus sekci otevřít znovu.</div>';
        });
      }, 180);
    });
  }
  if (id === "statsView") renderStats();
  if (id === "profileView") renderProfile();
  if (id === "weeklyChallengesView") renderWeeklyChallenges();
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

  // Nová fotografie = nové výsledky analýzy.
  $("vehicleType").value = "";
  $("model").value = "";
  $("fleetNumber").value = "";
  refreshCatalogSuggestions();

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
    0, 0, width, height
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
 * Evidenční čísla:
 * čtyři číslice, první číslice 1 až 7.
 * Stejné číslo musí být nalezeno alespoň ve dvou variantách.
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

  if (best[1] < 2) return "";
  if (second && best[1] === second[1]) return "";

  return best[0];
}

/*
 * HLAVNÍ ANALÝZA VOZIDLA
 *
 * 1. Zkusí pokročilou AI přes Cloudflare Worker.
 * 2. Použije místní rozpoznání typu a OCR čísla, pokud je potřeba.
 * 3. Podle evidenčního čísla ověří model v katalogu.
 */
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

  const notes = [];
  let recognizedNumber = "";
  let catalogMatched = false;

  // Nejprve zpracujeme výsledky pokročilé AI.
  if (aiResult) {
    const type = normalizeVehicleType(aiResult.vehicle_type);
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

    if (Number(aiResult.reference_images_used) > 0) {
      notes.push(
        `AI porovnala vozidlo s ${Number(aiResult.reference_images_used)} referenčními fotografiemi z katalogu.`
      );
    } else {
      notes.push(
        "AI neměla k dispozici referenční fotografie katalogových modelů."
      );
    }

    if (type && confidence >= 0.35) {
      $("vehicleType").value = type;
      notes.push(
        `Typ: ${type} (jistota AI ${Math.round(confidence * 100)} %).`
      );
    }

    if (
      fleetNumber &&
      numberConfidence >= 0.65 &&
      /^[1-7]\d{3}$/.test(fleetNumber)
    ) {
      recognizedNumber = fleetNumber;
      $("fleetNumber").value = fleetNumber;

      notes.push(
        `AI navrhla evidenční číslo ${fleetNumber}; ověř ho na fotografii.`
      );
    }

    if (model && confidence >= 0.45) {
      $("model").value = model;
      notes.push(`Možný model podle AI: ${model}.`);
    }

    // Přesná katalogová shoda z odpovědi AI.
    const catalogMatch = aiResult.catalog_match;

    if (
      catalogMatch?.match_type === "fleet_number" &&
      catalogMatch.vehicle
    ) {
      const verified = normalizeCatalogVehicle(catalogMatch.vehicle);
      const verifiedModel = catalogModelName(verified);
      const verifiedNumber = verified.fleet_number;

      if (
        verifiedNumber &&
        /^[1-7]\d{3}$/.test(verifiedNumber) &&
        (!recognizedNumber || verifiedNumber === recognizedNumber)
      ) {
        $("fleetNumber").value = verifiedNumber;
        recognizedNumber = verifiedNumber;

        if (verifiedModel) $("model").value = verifiedModel;

        const verifiedType = normalizeVehicleType(verified.vehicle_type);
        if (verifiedType) $("vehicleType").value = verifiedType;

        catalogMatched = true;

        notes.push(
          `Katalog DPMB: přesná shoda evidenčního čísla ${verifiedNumber}${verifiedModel ? ` – ${verifiedModel}` : ""}.`
        );
      }
    } else if (
      catalogMatch?.match_type === "model" &&
      catalogMatch.vehicle
    ) {
      const verified = normalizeCatalogVehicle(catalogMatch.vehicle);
      const verifiedModel = catalogModelName(verified);

      if (verifiedModel) {
        $("model").value = verifiedModel;
        notes.push(
          `Katalog DPMB: nalezen odpovídající model ${verifiedModel}. Evidenční číslo není tímto ověřeno.`
        );
      }
    } else if (
      catalogMatch?.match_type === "model_candidates"
    ) {
      notes.push(
        "Katalog DPMB: nalezeno více podobných modelů, vyber správný ručně."
      );
    }
  }

  // Místní rozpoznávání doplní údaje, které AI nezískala.
  const needLocalType = !$("vehicleType").value;
  const needLocalNumber = !$("fleetNumber").value;

  if (needLocalType || needLocalNumber) {
    status.textContent =
      "Doplňuji rozpoznávání v zařízení…";

    const tasks = [];

    tasks.push(
      needLocalType
        ? recognizeType(dataUrl)
        : Promise.resolve(null)
    );

    tasks.push(
      needLocalNumber
        ? readFleetNumber(dataUrl)
        : Promise.resolve("")
    );

    const results = await Promise.allSettled(tasks);

    const typeResult =
      results[0].status === "fulfilled"
        ? results[0].value
        : null;

    const numberResult =
      results[1].status === "fulfilled"
        ? results[1].value
        : "";

    if (typeResult?.type && !$("vehicleType").value) {
      $("vehicleType").value = typeResult.type;

      notes.push(
        `Místní odhad typu: ${typeResult.type} (orientační shoda ${Math.round(typeResult.confidence * 100)} %).`
      );
    }

    if (
      /^[1-7]\d{3}$/.test(numberResult) &&
      !$("fleetNumber").value
    ) {
      $("fleetNumber").value = numberResult;
      recognizedNumber = numberResult;

      notes.push(
        `OCR přečetlo možné evidenční číslo ${numberResult}; ověř ho na fotografii.`
      );
    }
  }

  // Katalog se zkusí i tehdy, když číslo přečetla pouze místní OCR.
  const finalNumber = String(
    $("fleetNumber").value || recognizedNumber || ""
  ).trim();

  if (/^[1-7]\d{3}$/.test(finalNumber) && !catalogMatched) {
    status.textContent =
      `Ověřuji vozidlo ${finalNumber} v katalogu…`;

    const lookup = await lookupCatalogByNumber(finalNumber);

    if (lookup.vehicle) {
      const vehicle = lookup.vehicle;
      const modelName = catalogModelName(vehicle);
      const type = normalizeVehicleType(vehicle.vehicle_type);

      $("fleetNumber").value = vehicle.fleet_number;

      if (modelName) {
        $("model").value = modelName;
      }

      if (type) {
        $("vehicleType").value = type;
      }

      catalogMatched = true;

      notes.push(
        `Ověřeno v katalogu podle evidenčního čísla ${vehicle.fleet_number}${modelName ? `: ${modelName}` : ""}.`
      );
    } else if (lookup.error) {
      notes.push(
        `Katalog vozidel se nepodařilo načíst: ${lookup.error}`
      );
    } else {
      notes.push(
        `Číslo ${finalNumber} nebylo v katalogu nalezeno. Model proto není ověřen.`
      );
    }
  }

  if (!$("vehicleType").value) {
    notes.push(
      "Typ vozidla se nepodařilo určit – vyber ho ručně."
    );
  }

  if (!$("model").value.trim()) {
    notes.push(
      "Model nebyl spolehlivě rozpoznán. Pokud není v katalogu, doplň ho ručně."
    );
  }

  if (!$("fleetNumber").value.trim()) {
    notes.push(
      "Evidenční číslo nebylo spolehlivě přečteno – zadej ho ručně."
    );
  }

  if (aiError) {
    notes.push("Pokročilá AI analýza nebyla dostupná.");
  }

  if (aiResult?.visible_evidence) {
    notes.push(
      `Viditelné znaky: ${String(aiResult.visible_evidence).slice(0, 240)}`
    );
  }

  notes.push(
    "AI i OCR mohou chybovat. Před uložením zkontroluj všechny údaje."
  );

  refreshCatalogSuggestions();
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
    ? `<button class="record-photo-btn" type="button" aria-label="Zobrazit fotografii vozidla"><img src="${escapeHtml(r.photo)}" alt="Fotografie vozidla"></button>`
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

  el.addEventListener("click", event => {
    const photoButton = event.target.closest(".record-photo-btn");
    if (photoButton) {
      event.preventDefault();
      event.stopPropagation();
      openPhoto(r);
    }
  });

  el.querySelector(".edit-btn").onclick = () => openEdit(r);

  el.querySelector(".delete-btn").onclick = async () => {
    if (!confirm("Opravdu smazat tento záznam?")) return;

    await dbDelete(r.id);

    records = records.filter(x => x.id !== r.id);

    render();
  };

  return el;
}

function openPhoto(record) {
  if (!record || typeof record.photo !== "string" || !record.photo.startsWith("data:image/")) {
    alert("U tohoto záznamu není uložená fotografie.");
    return;
  }
  const dialog = $("photoDialog");
  const image = $("photoDialogImage");
  if (!dialog || !image) {
    alert("Zobrazení fotografie se nepodařilo načíst. Aktualizuj aplikaci.");
    return;
  }
  image.src = record.photo;
  image.alt = `Fotografie vozidla ${record.number || ""}`.trim();
  $("photoDialogTitle").textContent = [record.number, record.model].filter(Boolean).join(" · ") || "Fotografie vozidla";
  if (dialog.open) dialog.close();
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

document.addEventListener("click", event => {
  if (event.target.closest("#closePhotoDialog")) {
    $("photoDialog").close();
  }
  if (event.target === $("photoDialog")) {
    $("photoDialog").close();
  }
});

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


/* TÝDENNÍ VÝZVY – vlastní náhodná trojice pro každého lokálního hráče. */
const WEEKLY_CHALLENGE_KEY = "dpmb_chytac_weekly_challenges_v1";

function getMondayDate(date = new Date()) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function weeklyDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getWeeklyChallengeState() {
  const monday = getMondayDate();
  const weekKey = weeklyDateKey(monday);
  const playerKey = `${WEEKLY_CHALLENGE_KEY}_${profile.username || "guest"}`;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(playerKey) || "null"); } catch {}

  const available = Array.isArray(window.DPMB_WEEKLY_CHALLENGES)
    ? window.DPMB_WEEKLY_CHALLENGES.filter(item => item && item.id && item.title && item.description && Number(item.target) > 0)
    : [];

  if (!saved || saved.weekKey !== weekKey || !Array.isArray(saved.challengeIds)) {
    const shuffled = [...available];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    saved = { weekKey, challengeIds: shuffled.slice(0, 3).map(item => item.id) };
    localStorage.setItem(playerKey, JSON.stringify(saved));
  }

  return { ...saved, monday, available, playerKey };
}

function awardWeeklyChallengeReward(state) {
  if (state.rewardClaimed) return "";
  const owned = new Set(profile.frameRewards || ["silver"]);
  const remaining = AVATAR_FRAMES.filter(frame => frame.id !== "silver" && !frame.eventOnly && !owned.has(frame.id));
  let message = "";

  if (remaining.length) {
    const reward = remaining[Math.floor(Math.random() * remaining.length)];
    profile.frameRewards = [...owned, reward.id];
    message = `Za splnění všech týdenních výzev získáváš ${reward.name.toLocaleLowerCase("cs")} rámeček avatara!`;
  } else if (!profile.specialRewards.includes(WEEKLY_MEDAL_ID)) {
    profile.specialRewards.push(WEEKLY_MEDAL_ID);
    message = "Máš všechny barevné rámečky! Za další splnění týdenních výzev získáváš doplněk 🎖.";
  } else {
    message = "Všechny barevné rámečky i týdenní medaili už máš. Výzvy jsou splněné!";
  }

  state.rewardClaimed = true;
  localStorage.setItem(state.playerKey, JSON.stringify({
    weekKey: state.weekKey,
    challengeIds: state.challengeIds,
    rewardClaimed: true
  }));
  saveProfile();
  renderProfile();
  return message;
}

function getChallengeManufacturer(model) {
  const value = String(model || "").trim();
  const known = ["Pragoimex", "Iveco", "Irisbus", "Solaris", "Škoda", "Skoda", "Tatra", "ČKD", "CKD", "SOR"];
  return known.find(name => value.toLocaleLowerCase("cs").startsWith(name.toLocaleLowerCase("cs"))) || "";
}

function getWeeklyPhotoRecords(monday) {
  const start = monday.getTime();
  const end = start + 7 * 24 * 60 * 60 * 1000;
  return records.filter(item => {
    const time = new Date(item.date).getTime();
    return Number.isFinite(time) && time >= start && time < end &&
      typeof item.photo === "string" && item.photo.startsWith("data:image/");
  });
}

function getWeeklyChallengeProgress(challenge, weekRecords) {
  const countType = type => weekRecords.filter(item => item.type === type).length;
  const unique = values => new Set(values.map(value => String(value || "").trim().toLocaleLowerCase("cs")).filter(Boolean)).size;
  switch (challenge.kind) {
    case "total": return weekRecords.length;
    case "type_count": return countType(challenge.type);
    case "type_total": return weekRecords.filter(item => challenge.types.includes(item.type)).length;
    case "type_mix": {
      const completed = Object.entries(challenge.requirements || {}).reduce((sum, [type, target]) => sum + Math.min(countType(type), target), 0);
      return completed;
    }
    case "unique_models": return unique(weekRecords.map(item => item.model));
    case "unique_models_type": return unique(weekRecords.filter(item => item.type === challenge.type).map(item => item.model));
    case "unique_manufacturers": return unique(weekRecords.map(item => getChallengeManufacturer(item.model)));
    case "unique_types": return unique(weekRecords.map(item => item.type));
    case "same_model": return Math.max(0, ...Object.values(weekRecords.reduce((groups, item) => {
      const key = String(item.model || "").trim().toLocaleLowerCase("cs");
      if (key) groups[key] = (groups[key] || 0) + 1;
      return groups;
    }, {})));
    case "unique_places": return unique(weekRecords.map(item => item.place));
    case "same_place": return Math.max(0, ...Object.values(weekRecords.reduce((groups, item) => {
      const key = String(item.place || "").trim().toLocaleLowerCase("cs");
      if (key) groups[key] = (groups[key] || 0) + 1;
      return groups;
    }, {})));
    case "model_mix": {
      return Object.entries(challenge.requirements || {}).reduce((sum, [type, target]) => {
        const models = unique(weekRecords.filter(item => item.type === type).map(item => item.model));
        return sum + Math.min(models, target);
      }, 0);
    }
    default: return 0;
  }
}

function renderWeeklyChallenges() {
  const target = $("weeklyChallengeList");
  if (!target) return;
  const state = getWeeklyChallengeState();
  const weekRecords = getWeeklyPhotoRecords(state.monday);
  const mondayLabel = state.monday.toLocaleDateString("cs-CZ");
  const nextMonday = new Date(state.monday);
  nextMonday.setDate(nextMonday.getDate() + 7);
  $("weeklyChallengeWeek").textContent = `Tvoje 3 náhodné výzvy · týden od ${mondayLabel} do ${new Date(nextMonday.getTime() - 1).toLocaleDateString("cs-CZ")}. Obnoví se v pondělí.`;
  const selected = state.challengeIds.map(id => state.available.find(item => item.id === id)).filter(Boolean);
  if (!selected.length) {
    target.className = "weekly-challenge-list empty";
    target.textContent = "V katalogu nejsou dostupné žádné výzvy.";
    return;
  }
  target.className = "weekly-challenge-list";
  target.innerHTML = "";
  const completion = selected.map(challenge => ({
    challenge,
    progress: getWeeklyChallengeProgress(challenge, weekRecords),
    goal: Number(challenge.target)
  }));
  const allDone = selected.length === 3 && completion.every(item => item.progress >= item.goal);
  let rewardMessage = "";
  if (allDone && !state.rewardClaimed) rewardMessage = awardWeeklyChallengeReward(state);

  completion.forEach(({ challenge, progress, goal }) => {
    const done = progress >= goal;
    const percent = Math.min(100, Math.round(progress / goal * 100));
    const card = document.createElement("article");
    card.className = `weekly-challenge-card${done ? " completed" : ""}`;
    card.innerHTML = `
      <div class="weekly-challenge-top"><span class="weekly-challenge-icon">${done ? "✓" : "🏆"}</span><span class="weekly-challenge-status">${done ? "Splněno" : "Probíhá"}</span></div>
      <strong>${escapeHtml(challenge.title)}</strong>
      <p>${escapeHtml(challenge.description)}</p>
      <div class="weekly-progress"><span style="width:${percent}%"></span></div>
      <small class="weekly-progress-text">${progress} / ${goal}</small>`;
    target.appendChild(card);
  });
  if (allDone) {
    const reward = document.createElement("p");
    reward.className = "weekly-reward-notice";
    reward.textContent = "Všechny 3 výzvy jsou splněné. Týdenní odměna byla vyzvednuta.";
    target.appendChild(reward);
  }
  if (rewardMessage) alert(rewardMessage);
}

function renderStats() {
  // Statistiky se přepočítají při každém otevření této sekce.
  const safeRecords = Array.isArray(records) ? records : [];
  $("tramCount").textContent = safeRecords.filter(r => r.type === "Tramvaj").length;
  $("trolleyCount").textContent = safeRecords.filter(r => r.type === "Trolejbus").length;
  $("busCount").textContent = safeRecords.filter(r => r.type === "Autobus").length;
  $("statsUnique").textContent = uniqueVehicleCount();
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
  renderWeeklyChallenges();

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
    // Uložení záznamu nesmí čekat na externí vyhledávání místa.
    // Pokud už máme GPS polohu, uložíme ji ihned; název místa dohledáme až na pozadí.
    const resolvedGeo = geo ? { ...geo } : null;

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

    let specialRewardMessage = "";
    try {
      specialRewardMessage = grantSpecialVehicleReward(item);
    } catch (rewardError) {
      console.error("Chyba při přidělování speciální odměny:", rewardError);
    }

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
    refreshCatalogSuggestions();

    $("locationStatus").textContent = (place
      ? (
          resolvedGeo
            ? "GPS poloha byla uložena."
            : "Záznam uložen. Místo se dohledává na mapě…"
        )
      : "Poloha je dobrovolná.") + publicMessage;

    render();

    showView("historyView");
    if (specialRewardMessage) {
      renderProfile();
      alert(specialRewardMessage);
    }

    // Geokódování běží až po uložení a nesmí zabránit přidání vozidla.
    if (place && !resolvedGeo) {
      resolvePlaceCoordinates(place, null, null)
        .then(async found => {
          if (!found) {
            $("locationStatus").textContent =
              "Vozidlo je uloženo, ale místo se nepodařilo najít na mapě." + publicMessage;
            return;
          }

          const saved = records.find(record => record.id === item.id);
          if (!saved) return;
          saved.geo = found;
          await dbPut(saved);
          $("locationStatus").textContent =
            "Vozidlo je uloženo a místo bylo přidáno na mapu." + publicMessage;
          render();
        })
        .catch(error => {
          console.warn("Dohledání místa na pozadí:", error);
          $("locationStatus").textContent =
            "Vozidlo je uloženo, ale místo se nepodařilo najít na mapě." + publicMessage;
        });
    }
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
    loadProfile();

    if (profile.username) {
      if ($("startupView")) $("startupView").hidden = false;
      if ($("startupStatus")) {
        $("startupStatus").textContent = "Přihlašujeme vás, počkejte prosím";
      }
    } else if ($("startupView")) {
      $("startupView").hidden = true;
    }

    if (!("indexedDB" in window)) {
      throw new Error(
        "Prohlížeč nepodporuje místní ukládání IndexedDB."
      );
    }

    db = await openDatabase();

    await migrateLegacyRecords();

    records = await dbGetAll();

    records.sort((a, b) =>
      new Date(b.date) - new Date(a.date)
    );

    // Načtení katalogu běží na pozadí; aplikaci neblokuje.
    loadCatalogSuggestions();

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
