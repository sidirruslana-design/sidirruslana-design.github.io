// Public projects page — reads projects from FolioStore (managed in admin.html).
const S = window.FolioStore;
const grid = document.getElementById("grid");
const tabsEl = document.getElementById("tabs");
const viewer = document.getElementById("viewer");
const viewerTitle = document.getElementById("viewer-title");
const viewerMeta = document.getElementById("viewer-meta");
const viewerImages = document.getElementById("viewer-images");
let projects = [];
let filter = "all";
let lastFocused = null;

async function render() {
  try {
    projects = await S.list();
  } catch (e) {
    console.error(e);
    grid.innerHTML = `<p class="notice">Projects are temporarily unavailable. Please try again later.</p>`;
    return;
  }
  const tabs = S.tabsHTML(projects, filter);
  filter = tabs.active;
  tabsEl.innerHTML = tabs.html;
  grid.innerHTML = projects.map((p, i) => `
    <button class="card" type="button" style="--i:${Math.min(i, 12)}" data-index="${i}" data-filter="${S.escape(S.filterKey(p))}"${filter !== "all" && S.filterKey(p) !== filter ? " hidden" : ""}>
      <img class="card__image" src="${S.escape(S.imageURL(p.cover))}" alt="${S.escape(p.title)}" loading="lazy" width="808" height="632">
      <span>
        <span class="card__title">${S.escape(p.title)}</span>
        <span class="card__meta">${S.escape(p.subtitle)}</span>
      </span>
    </button>
  `).join("");
}

// Filters
tabsEl.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  filter = tab.dataset.filter;
  tabsEl.querySelectorAll(".tab").forEach((t) => {
    const active = t === tab;
    t.classList.toggle("is-active", active);
    t.setAttribute("aria-selected", String(active));
  });
  grid.querySelectorAll(".card").forEach((card) => {
    card.hidden = filter !== "all" && card.dataset.filter !== filter;
  });
});

// Viewer
function openViewer(index) {
  const p = projects[index];
  viewerTitle.textContent = p.viewerTitle || p.title;
  viewerMeta.textContent = p.subtitle;
  const photos = p.photos && p.photos.length ? p.photos : [p.cover];
  viewerImages.innerHTML = photos.map((item, i) =>
    S.mediaHTML(item, "viewer__image", `${p.title} — ${i + 1}`)).join("");
  lastFocused = document.activeElement;
  viewer.hidden = false;
  viewerImages.scrollTop = 0;
  document.body.classList.add("is-locked");
  viewer.querySelector(".viewer__close").focus();
}

function closeViewer() {
  viewer.hidden = true;
  viewerImages.innerHTML = ""; // stops any playing videos
  document.body.classList.remove("is-locked");
  if (lastFocused && lastFocused !== document.body) lastFocused.focus();
}

grid.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (card) openViewer(Number(card.dataset.index));
});
viewer.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeViewer();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !viewer.hidden) closeViewer();
});

render();
