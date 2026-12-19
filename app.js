// DPMB Chytač – verze bez AI
// Záznamy včetně fotografií se ukládají do IndexedDB.
const DB_NAME = "dpmb_chytac_db";
const DB_VERSION = 1;
const STORE = "records";
const LEGACY_KEY = "dpmb_chytac_records_v1";

let records = [];
let photoData = "";
let geo = null;
let db;
const $ = id => document.getElementById(id);

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function dbGetAll() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
function dbPut(item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
function dbDelete(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function migrateLegacyRecords() {
  // Migrace starších záznamů z localStorage; původní data se smažou až po úspěšném převodu.
  let legacy;
  try { legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || "[]"); }
  catch { legacy = []; }
  if (!Array.isArray(legacy) || !legacy.length) return;
  const existing = await dbGetAll();
  const ids = new Set(existing.map(r => String(r.id)));
  for (const old of legacy) {
    if (!ids.has(String(old.id))) {
      await dbPut({
        ...old,
        id: old.id ?? Date.now() + Math.random(),
        type: old.type || "Jiné",
        model: old.model || "",
        number: old.number || "",
        place: old.place || "",
        note: old.note || "",
        photo: old.photo || "",
        date: old.date || new Date().toISOString(),
        geo: old.geo || null
      });
    }
  }
  // Zachováme původní kopii jako zálohu; nová verze už ji dále nepoužívá.
  localStorage.setItem(LEGACY_KEY + "_migrated", new Date().toISOString());
}
function showView(id) {
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === id));
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => showView(b.dataset.go)));
$("settingsBtn").onclick = () => $("infoDialog").showModal();
$("closeDialog").onclick = () => $("infoDialog").close();

function compressImage(dataUrl, maxSize = 1600, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Nelze zpracovat fotografii."));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try { resolve(canvas.toDataURL("image/jpeg", quality)); }
      catch (err) { reject(err); }
    };
    img.onerror = () => reject(new Error("Fotografii se nepodařilo načíst."));
    img.src = dataUrl;
  });
}
$("photoInput").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    alert("Vyber prosím obrazový soubor.");
    e.target.value = "";
    return;
  }
  $("photoLabel").textContent = "Zpracovávám fotografii…";
  try {
    const original = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    photoData = await compressImage(original);
    $("photoPreview").src = photoData;
    $("photoPreview").hidden = false;
    $("photoLabel").textContent = file.name;
  } catch (err) {
    photoData = "";
    $("photoLabel").textContent = "Fotografii se nepodařilo načíst.";
    alert(err.message || "Zkus vybrat jinou fotografii.");
  }
});
$("locationBtn").onclick = () => {
  if (!navigator.geolocation) {
    $("locationStatus").textContent = "Tento prohlížeč polohu nepodporuje.";
    return;
  }
  $("locationStatus").textContent = "Zjišťuji polohu…";
  navigator.geolocation.getCurrentPosition(pos => {
    geo = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    $("locationStatus").textContent = "Poloha přidána k záznamu.";
  }, () => {
    $("locationStatus").textContent = "Polohu se nepodařilo získat. Můžeš pokračovat bez ní.";
  }, { enableHighAccuracy: true, timeout: 10000 });
};
function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
}
function card(r) {
  const el = document.createElement("article");
  el.className = "record";
  const media = r.photo
    ? `<img src="${r.photo}" alt="Fotografie vozidla">`
    : `<div class="placeholder">🚌</div>`;
  const date = new Date(r.date).toLocaleString("cs-CZ", { dateStyle:"medium", timeStyle:"short" });
  const place = r.geo ? `${escapeHtml(r.place || "Místo neuvedeno")} · <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${encodeURIComponent(r.geo.lat)}&mlon=${encodeURIComponent(r.geo.lon)}#map=17/${encodeURIComponent(r.geo.lat)}/${encodeURIComponent(r.geo.lon)}">Zobrazit polohu</a>` : escapeHtml(r.place || "Místo neuvedeno");
  el.innerHTML = `${media}<div class="record-info">
    <strong>${escapeHtml(r.number)} · ${escapeHtml(r.model)}</strong>
    <small>${escapeHtml(r.type)} · ${escapeHtml(date)}</small>
    <small>${place}</small>${r.note ? `<p>${escapeHtml(r.note)}</p>` : ""}
  </div><button class="delete-btn" title="Smazat záznam" aria-label="Smazat">×</button>`;
  el.querySelector(".delete-btn").onclick = async () => {
    if (!confirm("Opravdu smazat tento záznam?")) return;
    try {
      await dbDelete(r.id);
      records = records.filter(x => x.id !== r.id);
      render();
    } catch (err) { alert("Záznam se nepodařilo smazat."); console.error(err); }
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
  const unique = new Set(records.map(r => String(r.number || "").trim().toLowerCase()).filter(Boolean)).size;
  $("totalCount").textContent = records.length;
  $("uniqueCount").textContent = unique;
  $("statsUnique").textContent = unique;
  $("tramCount").textContent = records.filter(r => r.type === "Tramvaj").length;
  $("trolleyCount").textContent = records.filter(r => r.type === "Trolejbus").length;
  $("busCount").textContent = records.filter(r => r.type === "Autobus").length;
  fillList($("recentList"), records.slice(0, 3), "Zatím tu nic není. Přidej své první vozidlo!");
  const q = ($("searchInput").value || "").toLowerCase().trim();
  fillList($("historyList"), records.filter(r =>
    [r.number, r.model, r.type, r.place, r.note].join(" ").toLowerCase().includes(q)
  ), "Zatím nemáš žádné záznamy.");
  fillList($("mapList"), records.filter(r => r.geo), "Zatím nejsou uložená žádná místa.");
}
$("searchInput").addEventListener("input", render);
$("recordForm").addEventListener("submit", async e => {
  e.preventDefault();
  const submit = e.submitter || $("recordForm").querySelector('[type="submit"]');
  submit.disabled = true;
  const item = {
    id: Date.now(),
    type: $("vehicleType").value,
    model: $("model").value.trim(),
    number: $("fleetNumber").value.trim(),
    place: $("place").value.trim(),
    note: $("note").value.trim(),
    photo: photoData,
    date: new Date().toISOString(),
    geo
  };
  try {
    await dbPut(item);
    records.unshift(item);
    e.target.reset();
    photoData = "";
    geo = null;
    $("photoPreview").hidden = true;
    $("photoPreview").removeAttribute("src");
    $("photoLabel").textContent = "Vyfotit nebo vybrat fotografii";
    $("locationStatus").textContent = "Poloha je dobrovolná.";
    render();
    showView("historyView");
  } catch (err) {
    console.error(err);
    alert("Záznam se nepodařilo uložit. Zkontroluj volné místo v zařízení a zkus menší fotografii.");
  } finally { submit.disabled = false; }
});
async function start() {
  try {
    if (!("indexedDB" in window)) throw new Error("Prohlížeč nepodporuje IndexedDB.");
    db = await openDatabase();
    await migrateLegacyRecords();
    records = await dbGetAll();
    records.sort((a, b) => new Date(b.date) - new Date(a.date));
    render();
  } catch (err) {
    console.error("Databáze:", err);
    alert("Aplikaci se nepodařilo otevřít úložiště záznamů. Zkus stránku obnovit.");
  }
}
start();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(err => console.error("Service Worker:", err));
}
