// Hero → Projects transition.
// On the hero: clicking "View projects" floods the screen with the projects
// page colour from the blob's centre while the hero text drifts apart and the
// blob swells and melts away. Then we navigate.
// On the projects page: header, filters and cards flow in (see styles.css,
// html.is-entering). The flag travels via sessionStorage.

(function () {
  const KEY = "folio-enter";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DURATION = 850; // ms — keep in sync with .page-wipe transition in styles.css

  // ---------- Hero page: exit ----------
  const hero = document.querySelector(".hero");
  const link = document.querySelector('.btn-pill[href="projects.html"]');

  if (hero && link) {
    link.addEventListener("click", (e) => {
      if (reduce || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      if (hero.classList.contains("hero--leaving")) return;

      const blob = document.querySelector(".hero__blob-wrap");
      const r = (blob || link).getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;

      const wipe = document.createElement("div");
      wipe.className = "page-wipe";
      wipe.style.setProperty("--x", x + "px");
      wipe.style.setProperty("--y", y + "px");
      document.body.appendChild(wipe);

      hero.classList.add("hero--leaving");
      // next frame → start the expanding circle
      requestAnimationFrame(() => requestAnimationFrame(() => wipe.classList.add("is-on")));

      try { sessionStorage.setItem(KEY, "1"); } catch (_) {}
      setTimeout(() => { location.href = link.href; }, DURATION);
    });

    // Coming back with the browser's Back button (page restored from cache):
    // undo the exit state so the hero isn't stuck covered.
    window.addEventListener("pageshow", (e) => {
      if (!e.persisted) return;
      hero.classList.remove("hero--leaving");
      document.querySelectorAll(".page-wipe").forEach((w) => w.remove());
    });
  }
})();
