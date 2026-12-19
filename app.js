const KEY = "dpmb_chytac_records_v1";
let records = JSON.parse(localStorage.getItem(KEY) || "[]");
let photoData = "";
let geo = null;

const $ = id => document.getElementById(id);
function save(){ localStorage.setItem(KEY, JSON.stringify(records)); render(); }
function showView(id){
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===id));
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===id));
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.go)));
$("settingsBtn").onclick=()=>$("infoDialog").showModal();
$("closeDialog").onclick=()=>$("infoDialog").close();

$("photoInput").addEventListener("change", e=>{
  const file=e.target.files[0]; if(!file)return;
  const reader=new FileReader();
  reader.onload=()=>{photoData=reader.result;$("photoPreview").src=photoData;$("photoPreview").hidden=false;$("photoLabel").textContent=file.name;};
  reader.readAsDataURL(file);
});
$("locationBtn").onclick=()=>{
  if(!navigator.geolocation){$("locationStatus").textContent="Tento prohlížeč polohu nepodporuje.";return;}
  $("locationStatus").textContent="Zjišťuji polohu…";
  navigator.geolocation.getCurrentPosition(pos=>{
    geo={lat:pos.coords.latitude,lon:pos.coords.longitude};
    $("locationStatus").textContent="Poloha přidána k záznamu.";
  },()=>{$("locationStatus").textContent="Polohu se nepodařilo získat. Můžeš pokračovat bez ní.";},{enableHighAccuracy:true,timeout:10000});
};
$("recordForm").addEventListener("submit",e=>{
  e.preventDefault();
  const item={
    id:Date.now(),type:$("vehicleType").value,model:$("model").value.trim(),
    number:$("fleetNumber").value.trim(),place:$("place").value.trim(),
    note:$("note").value.trim(),photo:photoData,date:new Date().toISOString(),geo
  };
  records.unshift(item);save();e.target.reset();photoData="";geo=null;
  $("photoPreview").hidden=true;$("photoLabel").textContent="Vyfotit nebo vybrat fotografii";
  $("locationStatus").textContent="Poloha je dobrovolná.";
  showView("historyView");
});
function card(r){
  const el=document.createElement("article");el.className="record";
  const media=r.photo?`<img src="${r.photo}" alt="Fotografie vozidla">`:`<div class="placeholder">🚌</div>`;
  const date=new Date(r.date).toLocaleString("cs-CZ",{dateStyle:"medium",timeStyle:"short"});
  el.innerHTML=`${media}<div class="record-info"><strong>${escapeHtml(r.number)} · ${escapeHtml(r.model)}</strong><small>${escapeHtml(r.type)} · ${date}</small><small>${escapeHtml(r.place||"Místo neuvedeno")}</small>${r.note?`<p>${escapeHtml(r.note)}</p>`:""}</div><button class="delete-btn" title="Smazat záznam" aria-label="Smazat">×</button>`;
  el.querySelector("button").onclick=()=>{if(confirm("Opravdu smazat tento záznam?")){records=records.filter(x=>x.id!==r.id);save();}};
  return el;
}
function escapeHtml(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function fillList(node,arr,empty){
  node.innerHTML="";
  if(!arr.length){node.className="record-list empty";node.textContent=empty;return;}
  node.className="record-list";arr.forEach(r=>node.appendChild(card(r)));
}
function render(){
  const unique=new Set(records.map(r=>r.number.toLowerCase())).size;
  $("totalCount").textContent=records.length;$("uniqueCount").textContent=unique;$("statsUnique").textContent=unique;
  $("tramCount").textContent=records.filter(r=>r.type==="Tramvaj").length;
  $("trolleyCount").textContent=records.filter(r=>r.type==="Trolejbus").length;
  $("busCount").textContent=records.filter(r=>r.type==="Autobus").length;
  fillList($("recentList"),records.slice(0,3),"Zatím tu nic není. Přidej své první vozidlo!");
  const q=($("searchInput").value||"").toLowerCase();
  fillList($("historyList"),records.filter(r=>[r.number,r.model,r.type,r.place].join(" ").toLowerCase().includes(q)),"Zatím nemáš žádné záznamy.");
  fillList($("mapList"),records.filter(r=>r.geo),"Zatím nejsou uložená žádná místa.");
}
$("searchInput").addEventListener("input",render);
render();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(()=>{});
