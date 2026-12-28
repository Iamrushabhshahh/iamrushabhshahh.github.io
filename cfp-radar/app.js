(function () {
  "use strict";

  const state = {
    all: [],
    regions: new Set(),
    categories: new Set(),
    lastSwept: null,
  };

  const els = {
    list: document.getElementById("cfp-list"),
    empty: document.getElementById("empty-state"),
    count: document.getElementById("results-count"),
    meta: document.getElementById("meta-line"),
    staleBanner: document.getElementById("stale-banner"),
    search: document.getElementById("filter-search"),
    status: document.getElementById("filter-status"),
    region: document.getElementById("filter-region"),
    category: document.getElementById("filter-category"),
    score: document.getElementById("filter-score"),
    funded: document.getElementById("filter-funded"),
    sortBy: document.getElementById("sort-by"),
    clear: document.getElementById("clear-filters"),
  };

  const todayUTC = (() => {
    const now = new Date();
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  })();

  function parseUTCDate(str) {
    if (!str || typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(str)) return null;
    const [y, m, d] = str.slice(0, 10).split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  }

  function daysUntil(dateUTC) {
    return Math.round((dateUTC - todayUTC) / 86400000);
  }

  function fmtDate(str) {
    const d = parseUTCDate(str);
    if (d === null) return str || "UNKNOWN";
    return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function isFunded(travelSupport) {
    if (!travelSupport) return false;
    return !/^(no travel|unknown|not stated)/i.test(travelSupport.trim());
  }

  function deadlineChip(ev) {
    const closes = parseUTCDate(ev.cfp_closes);
    if (!closes) {
      if (ev.cfp_opens && ev.cfp_opens !== "UNKNOWN" && ev.status !== "OPEN") {
        return { cls: "chip-deadline", text: `Opens ~${fmtDate(ev.cfp_opens)}`, urgent: false, past: false };
      }
      return { cls: "chip-deadline", text: "Deadline unknown", urgent: false, past: false };
    }
    const days = daysUntil(closes);
    if (days < 0) return { cls: "chip-deadline past", text: `Closed ${Math.abs(days)}d ago`, urgent: false, past: true };
    if (days === 0) return { cls: "chip-deadline urgent", text: "Closes today", urgent: true, past: false };
    if (days <= 10) return { cls: "chip-deadline urgent", text: `Closes in ${days}d`, urgent: true, past: false };
    return { cls: "chip-deadline ok", text: `Closes ${fmtDate(ev.cfp_closes)} (${days}d)`, urgent: false, past: false };
  }

  function scoreBadgeClass(score) {
    if (score >= 80) return "badge-score-high";
    if (score >= 65) return "badge-score-mid";
    return "badge-score-low";
  }

  function render() {
    const q = els.search.value.trim().toLowerCase();
    const statusFilter = els.status.value;
    const region = els.region.value;
    const category = els.category.value;
    const minScore = Number(els.score.value);
    const fundedOnly = els.funded.checked;
    const sortBy = els.sortBy.value;

    let rows = state.all.filter((ev) => {
      if (statusFilter === "ACTIONABLE") {
        if (!["OPEN", "ANNOUNCED", "EXPECTED"].includes(ev.status)) return false;
      } else if (statusFilter && ev.status !== statusFilter) {
        return false;
      }
      if (region && ev.region !== region) return false;
      if (category && ev.category !== category) return false;
      if ((ev.score || 0) < minScore) return false;
      if (fundedOnly && !isFunded(ev.travel_support)) return false;
      if (q) {
        const hay = [ev.name, ev.city, ev.country, ev.category, ev.series, ev.organiser, (ev.talks || []).join(" ")]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      if (sortBy === "score") {
        return (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name);
      }
      if (sortBy === "name") {
        return a.name.localeCompare(b.name);
      }
      // deadline, soonest first; past deadlines sink to the bottom; no date sinks furthest
      const da = parseUTCDate(a.cfp_closes);
      const db = parseUTCDate(b.cfp_closes);
      const ka = da === null ? Infinity : (daysUntil(da) >= 0 ? daysUntil(da) : 100000 - daysUntil(da));
      const kb = db === null ? Infinity : (daysUntil(db) >= 0 ? daysUntil(db) : 100000 - daysUntil(db));
      return ka - kb || (b.score || 0) - (a.score || 0);
    });

    els.count.textContent = `Showing ${rows.length} of ${state.all.length} tracked events`;
    els.empty.hidden = rows.length > 0;
    els.list.innerHTML = "";
    if (rows.length === 0) return;

    const frag = document.createDocumentFragment();
    const cap = 400; // keep the DOM responsive; refine filters for more precision
    rows.slice(0, cap).forEach((ev) => frag.appendChild(renderCard(ev)));
    els.list.appendChild(frag);
    if (rows.length > cap) {
      const note = document.createElement("p");
      note.className = "empty";
      note.textContent = `${rows.length - cap} more match your filters — narrow the search to see them.`;
      els.list.appendChild(note);
    }
  }

  function renderCard(ev) {
    const card = document.createElement("article");
    const dl = deadlineChip(ev);
    card.className = "cfp-card" + (dl.urgent ? " is-urgent" : "") + (dl.past ? " is-past" : "");

    const link = ev.cfp_url || ev.website || "";
    const place = [ev.city, ev.country].filter(Boolean).join(", ") || "Place unknown";
    const talks = Array.isArray(ev.talks) ? ev.talks : [];
    const sendThis = talks[0] || "";
    const alternates = talks.slice(1);

    card.innerHTML = `
      <div class="cfp-top">
        <div>
          <p class="cfp-name">${link ? `<a href="${escAttr(link)}" target="_blank" rel="noreferrer">${esc(ev.name)}</a>` : esc(ev.name)}</p>
          <p class="cfp-place">${esc(place)} · ${esc(ev.region || "Region unknown")} · ${esc(ev.format || "Format unknown")}</p>
        </div>
        <div class="cfp-badges">
          <span class="badge badge-score ${scoreBadgeClass(ev.score || 0)}">${ev.score ?? "–"}/100</span>
          <span class="badge badge-status-${esc(ev.status)}">${esc(ev.status)}</span>
        </div>
      </div>
      <div class="cfp-meta-row">
        <span class="chip ${dl.cls}">${esc(dl.text)}</span>
        <span class="chip">${esc(ev.category || "Uncategorised")}</span>
        ${ev.series ? `<span class="chip">${esc(ev.series)}</span>` : ""}
        ${ev.travel_support ? `<span class="chip">${esc(ev.travel_support)}</span>` : ""}
      </div>
      ${sendThis ? `<p class="cfp-talk"><strong>Send this:</strong> ${esc(sendThis)}</p>` : ""}
      ${alternates.length ? `<p class="cfp-notes">Also fits: ${alternates.map(esc).join(" · ")}</p>` : ""}
      ${ev.visa_note ? `<p class="cfp-notes">${esc(ev.visa_note)}</p>` : ""}
      ${ev.notes ? `<p class="cfp-notes">${esc(ev.notes)}</p>` : ""}
      <div class="cfp-foot">
        <span>${esc(ev.check_level || "")}${ev.confidence ? ` · confidence ${esc(ev.confidence)}` : ""}</span>
        <span>${ev.last_verified ? `checked ${esc(fmtDate(ev.last_verified))}` : ""}</span>
      </div>
    `;
    return card;
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escAttr(s) {
    return esc(s).replace(/`/g, "&#96;");
  }

  function populateSelect(select, values, placeholder) {
    const sorted = Array.from(values).filter(Boolean).sort((a, b) => a.localeCompare(b));
    sorted.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      select.appendChild(opt);
    });
  }

  function updateMeta() {
    const openCount = state.all.filter((e) => e.status === "OPEN").length;
    els.meta.textContent = `${state.all.length} tracked · ${openCount} open right now · last swept ${fmtDate(state.lastSwept)}`;

    if (state.lastSwept) {
      const sweptUTC = parseUTCDate(state.lastSwept);
      const age = daysUntil(sweptUTC) * -1;
      if (age >= 2) {
        els.staleBanner.hidden = false;
        els.staleBanner.textContent = `Last swept ${age} day${age === 1 ? "" : "s"} ago — deadlines below count down live, but any call opened since then won't be in this list until you re-run the sweep.`;
      }
    }
  }

  fetch("data/events.json")
    .then((r) => r.json())
    .then((data) => {
      state.all = data;
      data.forEach((ev) => {
        if (ev.region) state.regions.add(ev.region);
        if (ev.category) state.categories.add(ev.category);
        if (ev.last_verified && (!state.lastSwept || ev.last_verified > state.lastSwept)) {
          state.lastSwept = ev.last_verified;
        }
      });
      populateSelect(els.region, state.regions);
      populateSelect(els.category, state.categories);
      updateMeta();
      render();
    })
    .catch((err) => {
      els.list.innerHTML = `<p class="empty">Couldn't load data/events.json: ${esc(err.message)}</p>`;
      els.meta.textContent = "Failed to load.";
    });

  [els.search, els.status, els.region, els.category, els.score, els.funded, els.sortBy].forEach((el) => {
    el.addEventListener("input", render);
    el.addEventListener("change", render);
  });
  els.clear.addEventListener("click", () => {
    els.search.value = "";
    els.status.value = "OPEN";
    els.region.value = "";
    els.category.value = "";
    els.score.value = "65";
    els.funded.checked = false;
    els.sortBy.value = "deadline";
    render();
  });
})();
