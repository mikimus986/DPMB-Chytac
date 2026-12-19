
const KEY = "dpmb_chytac_records_v1";
const AI_ENDPOINT = "https://dpmb-chytac-ai.mikimus9.workers.dev/analyze";

let records = [];
let photoData = "";
let geo = null;

const $ = id => document.getElementById(id);

// Načtení uložených záznamů
try {
  records = JSON.parse(localStorage.getItem(KEY) || "[]");
  if (!Array.isArray(records)) records = [];
} catch {
  records = [];
}

// Ukládání
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
    render();
    return true;
  } catch (error) {
    alert("Úložiště telefonu je plné. Zkus odstranit některé starší fotografie.");
    console.error(error);
    return false;
  }
}

// Navigace
function showView(id) {
  document.querySelectorAll(".view").forEach(v =>
    v.classList.toggle("active", v.id === id)
  );

  document.querySelectorAll(".nav-item").forEach(b =>
    b.classList.toggle("active", b.dataset.view === id)
  );

  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-view]").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.view))
);

document.querySelectorAll("[data-go]").forEach(b =>
  b.addEventListener("click", () => showView(b.dataset.go))
);

$("settingsBtn").onclick = () => $("infoDialog").showModal();
$("closeDialog").onclick = () => $("infoDialog").close();

// Komprese fotografie
function compressImage(dataUrl, maxSize = 1400, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const scale = Math.min(
        1,
        maxSize / Math.max(img.width, img.height)
      );

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      resolve(canvas.toDataURL("image/jpeg", quality));
    };

    img.onerror = reject;
    img.src = dataUrl;
  });
}

// Výběr fotografie
$("photoInput").addEventListener("change", async e => {
  const file = e.target.files[0];
  if (!file) return;

  $("photoLabel").textContent = "Zpracovávám fotografii…";

  try {
    const reader = new FileReader();

    const original = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    photoData = await compressImage(original);

    $("photoPreview").src = photoData;
    $("photoPreview").hidden = false;
    $("photoLabel").textContent = file.name;

  } catch (error) {
    console.error(error);
    photoData = "";
    $("photoLabel").textContent = "Fotografii se nepodařilo načíst.";
    alert("Zkus vybrat jinou fotografii.");
  }
});

// Poloha
$("locationBtn").onclick = () => {
  if (!navigator.geolocation) {
    $("locationStatus").textContent =
      "Tento prohlížeč polohu nepodporuje.";
    return;
  }

  $("locationStatus").textContent = "Zjišťuji polohu…";

  navigator.geolocation.getCurrentPosition(
    pos => {
      geo = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude
      };

      $("locationStatus").textContent =
        "Poloha přidána k záznamu.";
    },
    () => {
      $("locationStatus").textContent =
        "Polohu se nepodařilo získat. Můžeš pokračovat bez ní.";
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
};

// Uložení spatření
$("recordForm").addEventListener("submit", e => {
  e.preventDefault();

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

  records.unshift(item);

  if (!save()) {
    records.shift();
    return;
  }

  e.target.reset();

  photoData = "";
  geo = null;

  $("photoPreview").hidden = true;
  $("photoPreview").removeAttribute("src");
  $("photoLabel").textContent =
    "Vyfotit nebo vybrat fotografii";

  $("locationStatus").textContent =
    "Poloha je dobrovolná.";

  $("aiStatus")?.remove();

  showView("historyView");
});

// Bezpečné zobrazování textu
function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

// Karta záznamu
function card(r) {
  const el = document.createElement("article");
  el.className = "record";

  const media = r.photo
    ? `<img src="${r.photo}" alt="Fotografie vozidla">`
    : `<div class="placeholder">🚌</div>`;

  const date = new Date(r.date).toLocaleString("cs-CZ", {
    dateStyle: "medium",
    timeStyle: "short"
  });

  el.innerHTML = `
    ${media}
    <div class="record-info">
      <strong>${escapeHtml(r.number)} · ${escapeHtml(r.model)}</strong>
      <small>${escapeHtml(r.type)} · ${date}</small>
      <small>${escapeHtml(r.place || "Místo neuvedeno")}</small>
      ${r.note ? `<p>${escapeHtml(r.note)}</p>` : ""}
    </div>
    <button class="delete-btn" title="Smazat záznam"
      aria-label="Smazat">×</button>
  `;

  el.querySelector("button").onclick = () => {
    if (confirm("Opravdu smazat tento záznam?")) {
      const oldRecords = records;
      records = records.filter(x => x.id !== r.id);

      if (!save()) records = oldRecords;
    }
  };

  return el;
}

// Výpisy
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

// Statistiky a historie
function render() {
  const unique = new Set(
    records.map(r => String(r.number).toLowerCase())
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

  const q = ($("searchInput").value || "").toLowerCase();

  fillList(
    $("historyList"),
    records.filter(r =>
      [r.number, r.model, r.type, r.place]
        .join(" ").toLowerCase().includes(q)
    ),
    "Zatím nemáš žádné záznamy."
  );

  fillList(
    $("mapList"),
    records.filter(r => r.geo),
    "Zatím nejsou uložená žádná místa."
  );
}

$("searchInput").addEventListener("input", render);

// AI rozpoznávání
function addAiControls() {
  const form = $("recordForm");

  const button = document.createElement("button");
  button.id = "aiRecognizeBtn";
  button.type = "button";
  button.className = "secondary";
  button.textContent = "✦ Rozpoznat vozidlo pomocí AI";

  const status = document.createElement("p");
  status.id = "aiStatus";
  status.className = "hint";
  status.setAttribute("aria-live", "polite");

  form.append(button, status);

  button.addEventListener("click", async () => {
    if (!photoData) {
      status.textContent =
        "Nejdříve vyfoť nebo vyber fotografii.";
      return;
    }

    button.disabled = true;
    button.textContent = "Rozpoznávám vozidlo…";
    status.textContent = "AI analyzuje fotografii…";

    try {
      const response = await fetch(AI_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ image: photoData })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "HTTP chyba " + response.status
        );
      }

      const types = {
        tramvaj: "Tramvaj",
        trolejbus: "Trolejbus",
        autobus: "Autobus"
      };

      const type = types[
        String(result.vehicle_type || "").toLowerCase()
      ];

      if (type) $("vehicleType").value = type;

      $("model").value = [
        result.manufacturer || "",
        result.model || ""
      ].filter(Boolean).join(" ");

      $("fleetNumber").value = result.fleet_number || "";

      const confidence = Math.round(
        Number(result.confidence || 0) * 100
      );

      status.textContent =
        "Rozpoznávání dokončeno. Jistota AI: " +
        confidence + "%. Zkontroluj všechny údaje.";

      if (result.visible_evidence) {
        status.textContent +=
          " Viditelné znaky: " + result.visible_evidence;
      }

    } catch (error) {
      console.error("AI chyba:", error);

      status.textContent =
        "AI se nepodařilo připojit: " + error.message;

    } finally {
      button.disabled = false;
      button.textContent = "✦ Rozpoznat vozidlo pomocí AI";
    }
  });
}

addAiControls();
render();

// Service Worker
if ("serviceWorker" in navigator &&
    location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js")
    .catch(error => console.error("Service Worker:", error));
}

