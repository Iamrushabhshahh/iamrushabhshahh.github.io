// Read-only: this file only ever reads data/cfps.json (and a public-domain
// world map from a CDN) and renders them client-side. There is no write
// path anywhere in this site.

const STATUS_LABEL = {
  open: "Open",
  not_open: "Not open yet",
  closed: "Closed",
  cancelled: "Cancelled",
  unknown: "Unknown",
};

const MAP_WIDTH = 960;
const MAP_HEIGHT = 500;

// The source tracker has inconsistent country strings for the same place
// (e.g. some editions say "USA", others "United States"). Normalizing here
// means the country filter, the map, and the country counts all agree —
// without it "USA" and "United States" show up as two separate, overlapping
// markers on the map and two separate options in the filter.
const COUNTRY_ALIASES = { "United States": "USA", "United Kingdom": "UK" };
function normalizeCountry(country) {
  return COUNTRY_ALIASES[country] || country;
}

let allItems = [];
let currentView = "list";
let mapReady = null; // { projection, svg, markerLayer }

async function load() {
  const [dataRes] = await Promise.all([
    fetch("data/cfps.json", { cache: "no-store" }),
    initMap(), // kicks off in parallel; resolves into mapReady
  ]);
  const payload = await dataRes.json();
  allItems = payload.items ?? [];

  const openCount = allItems.filter((i) => i.cfpStatus === "open").length;
  const countryCount = new Set(allItems.map((i) => i.country).filter(Boolean).map(normalizeCountry)).size;
  document.getElementById("meta-line").textContent =
    `${openCount} open right now · ${payload.count} editions on file across ${countryCount} countries — generated ${new Date(payload.generatedAt).toLocaleString()}`;

  const countries = Array.from(new Set(allItems.map((i) => i.country).filter(Boolean).map(normalizeCountry))).sort();
  const countrySelect = document.getElementById("filter-country");
  for (const c of countries) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    countrySelect.appendChild(opt);
  }

  render();
}

function formatLocation(item) {
  if (item.isVirtual) return "Online";
  const parts = [item.city, item.country].filter(Boolean);
  if (parts.length === 0) return item.isHybrid ? "Hybrid — location TBD" : "Location TBD";
  return parts.join(", ") + (item.isHybrid ? " (hybrid)" : "");
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date().toISOString().slice(0, 10);
  const target = new Date(dateStr + "T00:00:00Z").getTime();
  const now = new Date(today + "T00:00:00Z").getTime();
  return Math.round((target - now) / 86_400_000);
}

function getFilteredItems() {
  const status = document.getElementById("filter-status").value;
  const country = document.getElementById("filter-country").value;
  const days = document.getElementById("filter-days").value;
  const verifiedOnly = document.getElementById("filter-verified").checked;
  const search = document.getElementById("filter-search").value.trim().toLowerCase();

  let items = allItems.filter((i) => i.cfpClosesAt || i.cfpUrl); // this view is specifically about CFPs, not every conference on file
  if (status) items = items.filter((i) => i.cfpStatus === status);
  if (country) items = items.filter((i) => normalizeCountry(i.country) === country);
  if (verifiedOnly) items = items.filter((i) => i.isVerified);
  if (search) {
    items = items.filter((i) =>
      i.editionName.toLowerCase().includes(search) || (i.eventName ?? "").toLowerCase().includes(search)
    );
  }
  if (days) {
    const max = Number(days);
    items = items.filter((i) => {
      const d = daysUntil(i.cfpClosesAt);
      return d !== null && d >= 0 && d <= max;
    });
  }

  return items.slice().sort((a, b) => {
    const da = a.cfpClosesAt ?? "9999-99-99";
    const db = b.cfpClosesAt ?? "9999-99-99";
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

function render() {
  const items = getFilteredItems();

  document.getElementById("results-count").textContent =
    `Showing ${items.length} of ${allItems.length}`;

  renderList(items);
  renderMap(items);
}

function renderList(items) {
  const tbody = document.getElementById("cfp-rows");
  tbody.innerHTML = "";
  document.getElementById("empty-state").hidden = items.length > 0;

  for (const item of items) {
    const tr = document.createElement("tr");
    const d = daysUntil(item.cfpClosesAt);
    if (item.cfpStatus === "open" && d !== null && d >= 0 && d <= 7) {
      tr.className = "closing-soon";
    }

    const nameTd = document.createElement("td");
    const nameStrong = document.createElement("strong");
    nameStrong.textContent = item.editionName;
    nameTd.appendChild(nameStrong);
    if (!item.isVerified) {
      const mark = document.createElement("div");
      mark.className = "unverified-mark";
      mark.textContent = "unverified";
      nameTd.appendChild(mark);
    }
    tr.appendChild(nameTd);

    const locTd = document.createElement("td");
    locTd.textContent = formatLocation(item);
    tr.appendChild(locTd);

    const domainsTd = document.createElement("td");
    domainsTd.textContent = item.domains.join(", ");
    tr.appendChild(domainsTd);

    const closesTd = document.createElement("td");
    if (item.cfpClosesAt) {
      closesTd.textContent = d !== null && d >= 0 ? `${item.cfpClosesAt} (${d}d)` : item.cfpClosesAt;
    } else {
      closesTd.textContent = "—";
    }
    tr.appendChild(closesTd);

    const statusTd = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge badge-${item.cfpStatus}`;
    badge.textContent = STATUS_LABEL[item.cfpStatus] ?? item.cfpStatus;
    statusTd.appendChild(badge);
    tr.appendChild(statusTd);

    const linkTd = document.createElement("td");
    const href = item.cfpUrl || item.websiteUrl;
    if (href) {
      const a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noreferrer";
      a.textContent = item.cfpUrl ? "CFP" : "Website";
      linkTd.appendChild(a);
    } else {
      linkTd.textContent = "—";
    }
    tr.appendChild(linkTd);

    tbody.appendChild(tr);
  }
}

// --- Map view ---------------------------------------------------------

async function initMap() {
  if (typeof d3 === "undefined" || typeof topojson === "undefined") return; // CDN blocked/offline: map tab just stays empty
  try {
    const topo = await d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json");
    const land = topojson.feature(topo, topo.objects.countries);
    const projection = d3.geoNaturalEarth1().fitSize([MAP_WIDTH, MAP_HEIGHT], land);
    const path = d3.geoPath(projection);

    const svg = d3.select("#map-svg").attr("viewBox", `0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`);
    svg.append("path").attr("class", "sphere").attr("d", path({ type: "Sphere" }));
    svg.append("g").attr("class", "countries")
      .selectAll("path").data(land.features).join("path")
      .attr("class", "land").attr("d", path);
    const markerLayer = svg.append("g").attr("class", "markers");

    mapReady = { projection, svg, markerLayer };
    if (currentView === "map") renderMap(getFilteredItems());
  } catch (_) {
    // CDN unreachable (offline dev, ad blocker, etc.) — degrade silently, list view still works fully.
  }
}

function renderMap(items) {
  if (!mapReady) return;
  const { projection, markerLayer } = mapReady;

  const byCountry = new Map();
  for (const item of items) {
    if (!item.country) continue;
    const country = normalizeCountry(item.country);
    const centroid = COUNTRY_CENTROIDS[country];
    if (!centroid) continue; // virtual ("Online") or a country not yet in geo-data.js
    if (!byCountry.has(country)) byCountry.set(country, { centroid, names: [] });
    byCountry.get(country).names.push(item.editionName);
  }

  const data = Array.from(byCountry.entries()).map(([country, v]) => ({
    country,
    names: v.names,
    count: v.names.length,
    pos: projection([v.centroid[1], v.centroid[0]]),
  })).filter((d) => d.pos);

  const radius = (count) => 4 + Math.sqrt(count) * 2.2;

  markerLayer.selectAll("circle").data(data, (d) => d.country).join("circle")
    .attr("class", "marker")
    .attr("cx", (d) => d.pos[0])
    .attr("cy", (d) => d.pos[1])
    .attr("r", (d) => radius(d.count))
    .on("mouseenter", (event, d) => showTooltip(event.target, d))
    .on("mousemove", (event, d) => showTooltip(event.target, d))
    .on("mouseleave", hideTooltip)
    .on("click", (event, d) => {
      document.getElementById("filter-country").value = d.country;
      setView("list");
      render();
    });
}

function showTooltip(circleEl, d) {
  const tooltip = document.getElementById("map-tooltip");
  const container = document.getElementById("map-container");
  const circleRect = circleEl.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();

  const shown = d.names.slice(0, 6);
  const remaining = d.names.length - shown.length;
  tooltip.innerHTML = "";
  const title = document.createElement("strong");
  title.textContent = `${d.country} · ${d.count}`;
  tooltip.appendChild(title);
  const ul = document.createElement("ul");
  for (const name of shown) {
    const li = document.createElement("li");
    li.textContent = name;
    ul.appendChild(li);
  }
  if (remaining > 0) {
    const li = document.createElement("li");
    li.className = "more";
    li.textContent = `+${remaining} more`;
    ul.appendChild(li);
  }
  tooltip.appendChild(ul);

  tooltip.style.left = `${circleRect.left - containerRect.left + circleRect.width / 2}px`;
  tooltip.style.top = `${circleRect.top - containerRect.top}px`;
  tooltip.hidden = false;
}

function hideTooltip() {
  document.getElementById("map-tooltip").hidden = true;
}

function setView(view) {
  currentView = view;
  document.getElementById("view-list").hidden = view !== "list";
  document.getElementById("view-map").hidden = view !== "map";
  document.querySelectorAll('.seg--view [role="radio"]').forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.dataset.view === view));
  });
  if (view === "map") hideTooltip();
}

document.querySelectorAll('.seg--view [role="radio"]').forEach((btn) => {
  btn.addEventListener("click", () => setView(btn.dataset.view));
});

document.getElementById("filter-status").addEventListener("change", render);
document.getElementById("filter-country").addEventListener("change", render);
document.getElementById("filter-days").addEventListener("change", render);
document.getElementById("filter-verified").addEventListener("change", render);
document.getElementById("filter-search").addEventListener("input", render);
document.getElementById("clear-filters").addEventListener("click", () => {
  document.getElementById("filter-status").value = "";
  document.getElementById("filter-country").value = "";
  document.getElementById("filter-days").value = "";
  document.getElementById("filter-verified").checked = false;
  document.getElementById("filter-search").value = "";
  render();
});

load();
