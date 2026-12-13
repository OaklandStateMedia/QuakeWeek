const FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/";
const PLATES = "https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json";
// feed name, chart buckets, bucket size (ms), chart labels
const PERIODS = {
  hour:  { f: "all_hour",  n: 12, s: 3e5,  note: "per 5 minutes", from: "1 hour ago" },
  day:   { f: "all_day",   n: 24, s: 36e5, note: "per hour",      from: "24 hours ago" },
  week:  { f: "all_week",  n: 7,  s: 864e5, note: "per day",      from: "7 days ago" },
  month: { f: "all_month", n: 30, s: 864e5, note: "per day",      from: "30 days ago" }
};
const MAG_COLORS = ["#ffffcc", "#ffeda0", "#fed976", "#feb24c", "#fd8d3c", "#fc4e2a", "#e31a1c", "#b10026"];
const MAG_LABELS = ["under 1", "1–2", "2–3", "3–4", "4–5", "5–6", "6–7", "7+"];
const DEPTH_COLORS = ["#d7301f", "#fc8d59", "#fdcc8a", "#9ecae1", "#4292c6", "#08519c"];
const DEPTH_LABELS = ["0–10 km", "10–35 km", "35–70 km", "70–150 km", "150–300 km", "300+ km"];
const DEPTH_STEPS = [10, 35, 70, 150, 300];
const NEAR_KM = 500;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtTime = t => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(t);

// URL state: everything in the hash (#p=week&m=2.5&c=depth&q=alaska&v=lat,lon,zoom&id=...&embed=1)
const H = new URLSearchParams(location.hash.slice(1));
const embed = H.get("embed") === "1";
if (embed) document.body.classList.add("embed");
const pp = H.get("p");
let period = Object.keys(PERIODS).includes(pp) ? pp : "week", quakes = [], near = null, shown = [];
let openId = null, pendingId = H.get("id");
const vp = (H.get("v") || "").split(",").map(Number);
const view = vp.length === 3 && vp.every(isFinite) ? vp : [25, 10, 1.5];
document.querySelectorAll("#period button").forEach(b => b.classList.toggle("on", b.dataset.p === period));
if (H.has("m")) $("minMag").value = H.get("m");
if (H.get("c") === "depth") $("colorBy").value = "depth";
if (H.get("s") === "mag") $("sortBy").value = "mag";
if (H.has("q")) $("search").value = H.get("q");
if (H.get("pl") === "0") $("plates").checked = false;
if (H.get("fl") === "0") $("faults").checked = false;

// mode: "embed" or "full" forces it; otherwise keep the current mode
function stateHash(mode) {
  const p = new URLSearchParams(), c = map.getCenter();
  if (period !== "week") p.set("p", period);
  if (+$("minMag").value !== 1) p.set("m", $("minMag").value);
  if (colorMode() !== "mag") p.set("c", colorMode());
  if ($("sortBy").value === "mag") p.set("s", "mag");
  if ($("search").value.trim()) p.set("q", $("search").value.trim());
  if (!$("plates").checked) p.set("pl", "0");
  if (!$("faults").checked) p.set("fl", "0");
  p.set("v", [c.lat.toFixed(2), c.lng.toFixed(2), map.getZoom().toFixed(2)].join(","));
  if (openId) p.set("id", openId);
  if (mode === "embed" || (mode === undefined && embed)) p.set("embed", "1");
  return "#" + p;
}
const shareUrl = mode => location.href.split("#")[0] + stateHash(mode);
let syncTimer;
function sync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { try { history.replaceState(null, "", stateHash()); } catch (e) {} }, 300);
}
// Light and dark basemaps: OpenStreetMap data served as vector tiles by OpenFreeMap
const STYLES = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/fiord" };
const dark = matchMedia("(prefers-color-scheme: dark)");
let theme = "auto"; // "auto" follows the device; "light" / "dark" override it
try { const t = localStorage.getItem("qw-theme"); if (t === "light" || t === "dark") theme = t; } catch (e) {}
const isDark = () => theme === "dark" || (theme === "auto" && dark.matches);
const styleUrl = () => STYLES[isDark() ? "dark" : "light"];
let curStyle = styleUrl(), activePopup = null, platesData = null;
let currentFC = { type: "FeatureCollection", features: [] };

const map = new maplibregl.Map({
  container: "map", style: curStyle, center: [view[1], view[0]], zoom: view[2],
  minZoom: 1, maxZoom: 14, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true }
});
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

// The GeoJSON is passed as a URL so the map's worker downloads and parses it off the main thread
function addFaults() {
  if (map.getLayer("faults")) return;
  // Browsers won't fetch() local files, so a page opened from a folder loads faults.js as a script instead
  if (location.protocol === "file:" && !window.FAULTS) {
    if (!window.faultsScript) {
      const s = window.faultsScript = document.createElement("script");
      s.src = "faults.js?v=1";
      s.onload = () => { try { addFaults(); } catch (e) {} };
      s.onerror = () => { faultsFailed = true; faultHint(); };
      document.head.appendChild(s);
    }
    return;
  }
  if (!map.getSource("faults")) map.addSource("faults", { type: "geojson", maxzoom: 10, data: window.FAULTS || new URL("faults.json?v=1", location.href).href });
  map.addLayer({ id: "faults", type: "line", source: "faults", minzoom: 3,
    layout: { visibility: $("faults").checked ? "visible" : "none" },
    paint: { "line-color": "#d5968f", "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 8, 1.8] } },
    map.getLayer("plates") ? "plates" : map.getLayer("quakes") ? "quakes" : undefined);
}
function addPlates() {
  if (!platesData || map.getSource("plates")) return;
  map.addSource("plates", { type: "geojson", data: platesData });
  map.addLayer({ id: "plates", type: "line", source: "plates",
    layout: { visibility: $("plates").checked ? "visible" : "none" },
    paint: { "line-color": "#d93a27", "line-width": 1.2, "line-opacity": 0.6, "line-dasharray": [4, 3] } },
    map.getLayer("quakes") ? "quakes" : undefined);
}
function addQuakes() {
  if (map.getSource("quakes")) return;
  map.addSource("quakes", { type: "geojson", data: currentFC });
  map.addLayer({ id: "quakes", type: "circle", source: "quakes",
    layout: { "circle-sort-key": ["get", "mag"] }, // strongest drawn on top
    paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "c"], "circle-opacity": 0.85,
      "circle-stroke-width": ["case", ["==", ["get", "f"], 1], 2, 0.8],
      "circle-stroke-color": ["case", ["==", ["get", "f"], 1], "#ffffff", "#000000"] } });
}
// Fires for the first style and again after every theme switch, which wipes custom layers
map.on("style.load", () => { if ($("faults").checked) addFaults(); addPlates(); addQuakes(); });

function setMapStyle() {
  const u = styleUrl();
  if (u !== curStyle) { curStyle = u; map.setStyle(u, { diff: false }); }
}
dark.addEventListener("change", () => { if (theme === "auto") setMapStyle(); });
function applyTheme() {
  if (theme === "auto") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.dataset.theme = theme;
  $("themeBtn").textContent = "Theme: " + theme[0].toUpperCase() + theme.slice(1);
  setMapStyle();
}
$("themeBtn").addEventListener("click", () => {
  theme = { auto: "light", light: "dark", dark: "auto" }[theme];
  try { theme === "auto" ? localStorage.removeItem("qw-theme") : localStorage.setItem("qw-theme", theme); } catch (e) {}
  applyTheme();
});
applyTheme();

function color(q) {
  if (colorMode() === "depth") {
    let i = DEPTH_STEPS.findIndex(d => q.depth < d);
    return DEPTH_COLORS[i < 0 ? DEPTH_STEPS.length : i];
  }
  return MAG_COLORS[Math.max(0, Math.min(7, Math.floor(q.mag)))];
}
const colorMode = () => $("colorBy").value;
const radius = m => 2.5 + Math.pow(Math.max(m, 0), 1.9) * 0.55;

function ago(t) {
  const m = Math.round((Date.now() - t) / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.floor(m / 60);
  if (h < 24) return h + (h === 1 ? " hour ago" : " hours ago");
  const d = Math.floor(h / 24);
  return d + (d === 1 ? " day ago" : " days ago");
}
function km(a, b, c, d) {
  const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const region = p => { const i = p.lastIndexOf(", "); return i > -1 ? p.slice(i + 2) : p; };

async function load() {
  $("updated").textContent = "Updating…";
  try {
    const res = await fetch(FEED + PERIODS[period].f + ".geojson");
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    quakes = data.features.filter(f => f.properties.mag != null).map(f => {
      const p = f.properties, [lon, lat, depth] = f.geometry.coordinates;
      return { id: f.id, mag: p.mag, place: p.place || "Unnamed location", time: p.time, lat, lon, depth,
               felt: p.felt, tsunami: p.tsunami, alert: p.alert, url: p.url };
    });
    $("updated").textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. ${quakes.length.toLocaleString()} earthquakes in this period.`;
    render();
  } catch (e) {
    $("updated").textContent = "Couldn't reach USGS. Check your connection and try again.";
    $("list").innerHTML = '<li class="empty">No data loaded. This page retries every 5 minutes.</li>';
  }
}

function popup(q) {
  const flags = [q.tsunami ? "Tsunami message issued" : "", q.alert ? "PAGER alert: " + q.alert : ""].filter(Boolean)
    .map(t => `<div><span class="tag">${esc(t)}</span></div>`).join("");
  return `<div class="pop"><b class="big">M ${q.mag.toFixed(1)}</b><br><b>${esc(q.place)}</b><br>
    ${fmtTime(q.time)} (${ago(q.time)})<br>Depth: ${q.depth.toFixed(1)} km
    ${q.felt ? `<br>${q.felt.toLocaleString()} "felt it" reports` : ""}${flags}
    <br><a href="${esc(q.url)}" target="_blank" rel="noopener">Details on USGS</a></div>`;
}

function render() {
  const min = +$("minMag").value, term = $("search").value.trim().toLowerCase();
  $("magOut").textContent = min.toFixed(1);
  shown = quakes.filter(q => q.mag >= min && (!term || q.place.toLowerCase().includes(term)) &&
    (!near || km(near.lat, near.lon, q.lat, q.lon) <= NEAR_KM));

  currentFC = { type: "FeatureCollection", features: shown.map(q => ({
    type: "Feature", geometry: { type: "Point", coordinates: [q.lon, q.lat] },
    properties: { id: q.id, mag: q.mag, c: color(q), r: radius(q.mag), f: Date.now() - q.time < 36e5 ? 1 : 0 } })) };
  try { const s = map.getSource("quakes"); if (s) s.setData(currentFC); } catch (e) {}
  stats(); chart(); list(); legend();
  if (pendingId) { const pq = shown.find(x => x.id === pendingId); if (pq) openPopupFor(pq); pendingId = null; }
  sync();
}

function stats() {
  $("embedStat").textContent = shown.length
    ? `${shown.length.toLocaleString()} earthquakes, strongest M ${shown.reduce((a, q) => Math.max(a, q.mag), 0).toFixed(1)}`
    : "No earthquakes match";
  if (!shown.length) { $("stats").innerHTML = '<div class="stat wide"><span>No earthquakes match these filters.</span></div>'; return; }
  const top = shown.reduce((a, b) => (b.mag > a.mag ? b : a));
  const avg = shown.reduce((s, q) => s + q.mag, 0) / shown.length;
  const big = shown.filter(q => q.mag >= 4.5).length;
  const counts = {};
  shown.forEach(q => { const r = region(q.place); counts[r] = (counts[r] || 0) + 1; });
  const [reg, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  $("stats").innerHTML = `
    <div class="stat"><b>${shown.length.toLocaleString()}</b><span>earthquakes shown</span></div>
    <div class="stat"><b>${big.toLocaleString()}</b><span>magnitude 4.5 or higher</span></div>
    <div class="stat link" data-id="${esc(top.id)}" tabindex="0" role="button"><b>M ${top.mag.toFixed(1)}</b><span>strongest. Tap to view</span></div>
    <div class="stat"><b>M ${avg.toFixed(1)}</b><span>average magnitude</span></div>
    <div class="stat wide"><b>${esc(reg)}</b><span>most active region (${n.toLocaleString()} earthquakes)</span></div>`;
}

function chart() {
  const P = PERIODS[period], buckets = Array(P.n).fill(0), now = Date.now();
  shown.forEach(q => { const i = Math.floor((now - q.time) / P.s); if (i >= 0 && i < P.n) buckets[P.n - 1 - i]++; });
  const max = Math.max(1, ...buckets);
  $("chart").innerHTML = buckets.map((c, i) =>
    `<div class="bar${c === max && c > 0 ? " hi" : ""}" style="height:${(c / max) * 100}%" title="${c} earthquakes"></div>`).join("");
  $("chartNote").textContent = P.note; $("axisL").textContent = P.from;
}

function list() {
  const sort = $("sortBy").value;
  const rows = shown.slice().sort((a, b) => sort === "mag" ? b.mag - a.mag : b.time - a.time);
  $("listTitle").textContent = near ? `Within ${NEAR_KM} km of you` : "Earthquakes";
  if (!rows.length) { $("list").innerHTML = '<li class="empty">Nothing here. Lower the minimum magnitude or widen the time period.</li>'; return; }
  $("list").innerHTML = rows.slice(0, 150).map(q => `
    <li data-id="${esc(q.id)}" tabindex="0">
      <span class="m" style="background:${color(q)}">${q.mag.toFixed(1)}</span>
      <span class="pl">${esc(q.place)}</span>
      <span class="meta">${Date.now() - q.time < 36e5 ? '<span class="new">New</span> ' : ""}${ago(q.time)}, ${q.depth.toFixed(0)} km deep${near ? ", " + Math.round(km(near.lat, near.lon, q.lat, q.lon)) + " km away" : ""}</span>
    </li>`).join("") +
    (rows.length > 150 ? `<li class="empty">Showing 150 of ${rows.length.toLocaleString()}. Raise the minimum magnitude to narrow down.</li>` : "");
}

function legend() {
  const d = colorMode() === "depth";
  const cols = d ? DEPTH_COLORS : MAG_COLORS, labs = d ? DEPTH_LABELS : MAG_LABELS;
  $("legend").innerHTML = $("embedLegend").innerHTML = (d ? "<span>Depth:</span>" : "<span>Magnitude:</span>") +
    cols.map((c, i) => `<span><i style="background:${c}"></i>${labs[i]}</span>`).join("");
}

function showPopup(lngLat, html, id) {
  if (activePopup) activePopup.remove();
  const p = activePopup = new maplibregl.Popup({ maxWidth: "280px", offset: 8 }).setLngLat(lngLat).setHTML(html).addTo(map);
  openId = id; sync();
  p.on("close", () => { if (activePopup === p) { activePopup = null; openId = null; sync(); } });
}
const openPopupFor = q => showPopup([q.lon, q.lat], popup(q), q.id);
function focusQuake(id) {
  const q = quakes.find(x => x.id === id);
  if (!q) return;
  map.flyTo({ center: [q.lon, q.lat], zoom: Math.max(map.getZoom(), 4.5), duration: 800 });
  openPopupFor(q);
}
// A few pixels of slack makes small circles easy to tap on phones
const featAt = pt => map.getLayer("quakes")
  ? map.queryRenderedFeatures([[pt.x - 6, pt.y - 6], [pt.x + 6, pt.y + 6]], { layers: ["quakes"] })[0] : null;
const faultAt = pt => map.getLayer("faults") && map.getLayoutProperty("faults", "visibility") === "visible"
  ? map.queryRenderedFeatures([[pt.x - 4, pt.y - 4], [pt.x + 4, pt.y + 4]], { layers: ["faults"] })[0] : null;
map.on("click", e => {
  const f = featAt(e.point), q = f && quakes.find(x => x.id === f.properties.id);
  if (q) return openPopupFor(q);
  const ft = faultAt(e.point);
  if (ft) showPopup(e.lngLat, `<div class="pop"><b>${esc(ft.properties.n || "Unnamed fault segment")}</b><br><span style="color:#5d6e73">Mapped active fault</span></div>`, null);
});
let hoverBusy = false; // at most one hit-test per frame, and none while the map is moving
map.on("mousemove", e => {
  if (hoverBusy || map.isMoving()) return;
  hoverBusy = true;
  requestAnimationFrame(() => { map.getCanvas().style.cursor = featAt(e.point) || faultAt(e.point) ? "pointer" : ""; hoverBusy = false; });
});

let faultsFailed = false;
function faultHint() {
  const el = $("faultHint"); if (!el) return;
  const msg = faultsFailed ? "Fault data didn't load. Check that faults.json and faults.js are in the same folder as index.html."
    : $("faults").checked && map.getZoom() < 3 ? "Zoom in to see fault lines." : "";
  el.textContent = msg; el.hidden = !msg;
}
map.on("error", e => { if (e.sourceId === "faults") { faultsFailed = true; console.warn("Fault lines not loaded:", e.error); faultHint(); } });
async function loadPlates() {
  if (platesData) return;
  try {
    platesData = await (await fetch(PLATES)).json();
    try { addPlates(); } catch (e) { map.once("idle", addPlates); }
  } catch (e) {}
}

// Events
$("period").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  period = b.dataset.p;
  document.querySelectorAll("#period button").forEach(x => x.classList.toggle("on", x === b));
  load();
});
["minMag", "search", "sortBy"].forEach(id => $(id).addEventListener("input", render));
$("colorBy").addEventListener("change", render);
$("faults").addEventListener("change", () => {
  if (map.getLayer("faults")) map.setLayoutProperty("faults", "visibility", $("faults").checked ? "visible" : "none");
  else { try { addFaults(); } catch (e) {} }
  faultHint(); sync();
});
$("plates").addEventListener("change", () => {
  if (map.getLayer("plates")) map.setLayoutProperty("plates", "visibility", $("plates").checked ? "visible" : "none");
  else loadPlates();
  sync();
});
const pick = e => { const el = e.target.closest("[data-id]"); if (el) focusQuake(el.dataset.id); };
$("list").addEventListener("click", pick);
$("stats").addEventListener("click", pick);
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("[data-id]")) pick(e); });
$("near").addEventListener("click", () => {
  const btn = $("near");
  if (near) { near = null; btn.classList.remove("on"); btn.textContent = "Near me"; map.flyTo({ center: [10, 25], zoom: 1.5 }); return render(); }
  if (!navigator.geolocation) { btn.textContent = "Not supported"; return; }
  btn.textContent = "Locating…";
  navigator.geolocation.getCurrentPosition(p => {
    near = { lat: p.coords.latitude, lon: p.coords.longitude };
    btn.classList.add("on"); btn.textContent = "Show all";
    map.flyTo({ center: [near.lon, near.lat], zoom: 5 });
    render();
  }, () => { btn.textContent = "Location blocked"; setTimeout(() => (btn.textContent = "Near me"), 2500); });
});

// Shareable links and embed code
map.on("moveend", sync);
map.on("zoomend", faultHint);
async function copy(text, btn) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; }
  catch (e) { prompt("Copy this:", text); }
  setTimeout(() => (btn.textContent = old), 1800);
}
$("share").addEventListener("click", e => copy(shareUrl("full"), e.currentTarget));
$("embedCode").addEventListener("click", e => copy(
  `<iframe src="${esc(shareUrl("embed"))}" title="Live earthquake map" width="100%" height="480" style="border:0;border-radius:8px" loading="lazy"></iframe>`, e.currentTarget));
$("embedLink").addEventListener("click", e => { e.currentTarget.href = shareUrl("full"); });

// Diagnostics: add debug=1 to the URL hash to show a status box on the map
if (H.get("debug") === "1") {
  const box = document.body.appendChild(document.createElement("pre")), errs = [];
  box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9999;margin:0;padding:8px;max-width:90vw;max-height:40vh;overflow:auto;background:#000c;color:#0f0;font:11px/1.3 monospace;white-space:pre-wrap";
  const upd = () => { try {
    box.textContent = `zoom ${map.getZoom().toFixed(2)}\nlayers: ${map.getStyle().layers.slice(-4).map(l => l.id).join(", ")}\n` +
      `faults layer: ${!!map.getLayer("faults")}  source loaded: ${map.getSource("faults") ? map.isSourceLoaded("faults") : "n/a"}\n` +
      `faults in view: ${map.getLayer("faults") ? map.queryRenderedFeatures({ layers: ["faults"] }).length : "n/a"}\n` + errs.slice(-5).join("\n");
  } catch (e) { box.textContent = "debug error: " + e; } };
  map.on("error", e => { errs.push("map error: " + ((e.error && e.error.message) || e.message || e)); upd(); });
  addEventListener("error", e => { errs.push("js error: " + e.message); upd(); });
  map.on("idle", upd); map.on("moveend", upd);
}

// About dialog
const about = $("about");
$("aboutBtn").addEventListener("click", () => about.showModal());
about.querySelectorAll("details").forEach(d => d.addEventListener("toggle", () => {
  if (d.open) about.querySelectorAll("details").forEach(o => { if (o !== d) o.open = false; });
}));
$("aboutClose").addEventListener("click", () => about.close());
about.addEventListener("click", e => { if (e.target === about) about.close(); });

// Back to top (the sidebar is the scroll container, which matters most on phones)
const panel = document.querySelector(".panel"), topBtn = $("toTop");
panel.addEventListener("scroll", () => topBtn.classList.toggle("show", panel.scrollTop > 400), { passive: true });
topBtn.addEventListener("click", () => panel.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));

load();
loadPlates();
faultHint();
setInterval(load, 5 * 60 * 1000); // auto-refresh so the page is always current
