/* Three-state theme engine (light / system / dark), same approach as
   rushabhshah.dev, so the two sites feel like one product. No-flash
   inline script below sets data-theme/data-pref before this file loads;
   this just keeps them in sync afterwards and wires up the .seg control. */
(function () {
  const STORAGE_KEY = "theme";
  const VALID = ["light", "system", "dark"];
  const root = document.documentElement;
  const themeMetaEl = document.querySelector('meta[name="theme-color"]');
  let mql = null;

  function readPreference() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return VALID.includes(raw) ? raw : "system";
    } catch (_) {
      return "system";
    }
  }
  function writePreference(pref) {
    try { localStorage.setItem(STORAGE_KEY, pref); } catch (_) {}
  }
  function systemTheme() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function resolveTheme(pref) {
    return pref === "system" ? systemTheme() : pref;
  }
  function paint(resolved) {
    root.classList.add("theme-anim");
    clearTimeout(paint._t);
    paint._t = setTimeout(() => root.classList.remove("theme-anim"), 600);
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
    if (themeMetaEl) themeMetaEl.setAttribute("content", resolved === "light" ? "#f5f8ff" : "#050a1c");
  }
  function followSystem(follow) {
    if (mql) { mql.removeEventListener("change", onSystemChange); mql = null; }
    if (follow) {
      mql = window.matchMedia("(prefers-color-scheme: dark)");
      mql.addEventListener("change", onSystemChange);
    }
  }
  function onSystemChange() { paint(systemTheme()); }
  function syncControls(pref) {
    document.querySelectorAll('.seg [role="radio"]').forEach((btn) => {
      const checked = btn.dataset.value === pref;
      btn.setAttribute("aria-checked", String(checked));
      btn.tabIndex = checked ? 0 : -1;
    });
  }
  function setTheme(pref) {
    if (!VALID.includes(pref)) return;
    writePreference(pref);
    root.dataset.pref = pref;
    followSystem(pref === "system");
    paint(resolveTheme(pref));
    syncControls(pref);
  }

  const initialPref = readPreference();
  followSystem(initialPref === "system");

  document.addEventListener("DOMContentLoaded", () => {
    syncControls(initialPref);
    document.querySelectorAll('.seg[role="radiogroup"]').forEach((group) => {
      const radios = Array.from(group.querySelectorAll('[role="radio"]'));
      radios.forEach((btn, i) => {
        btn.addEventListener("click", () => setTheme(btn.dataset.value));
        btn.addEventListener("keydown", (e) => {
          let dir = 0;
          if (e.key === "ArrowRight" || e.key === "ArrowDown") dir = 1;
          else if (e.key === "ArrowLeft" || e.key === "ArrowUp") dir = -1;
          else return;
          e.preventDefault();
          const next = radios[(i + dir + radios.length) % radios.length];
          next.focus();
          setTheme(next.dataset.value);
        });
      });
    });
  });
})();
