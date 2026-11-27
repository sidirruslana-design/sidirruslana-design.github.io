// Admin dashboard: list, filter, edit and delete projects.
const S = window.FolioStore;
const grid = document.getElementById("grid");
const createCard = grid.querySelector(".card-create");
const menu = document.getElementById("menu");
const menuEdit = document.getElementById("menu-edit");
const menuDelete = document.getElementById("menu-delete");
const deleteDialog = document.getElementById("delete-dialog");
const deleteConfirm = document.getElementById("delete-confirm");

let filter = "all";
let menuFor = null;     // project id the menu is open for
let menuTrigger = null; // the ⋮ button that opened it

function showNotice(msg, isError) {
  grid.querySelectorAll(".notice").forEach((n) => n.remove());
  if (!msg) return;
  const p = document.createElement("p");
  p.className = "notice" + (isError ? " notice--error" : "");
  p.textContent = msg;
  grid.prepend(p);
}

async function render() {
  let projects;
  try {
    projects = await S.adminList();
    showNotice(location.hash ? "Saved. The public site updates in about a minute." : "");
  } catch (e) {
    showNotice("Could not load projects: " + e.message, true);
    return;
  }
  const tabs = S.tabsHTML(projects, filter);
  filter = tabs.active;
  tabsEl.innerHTML = tabs.html;
  grid.querySelectorAll(".card").forEach((c) => c.remove());
  const html = projects.map((p) => `
    <article class="card card--admin" data-id="${S.escape(p.id)}" data-filter="${S.escape(S.filterKey(p))}"${filter !== "all" && S.filterKey(p) !== filter ? " hidden" : ""}>
      <a class="card__link" href="editor.html?id=${encodeURIComponent(p.id)}" aria-label="Edit ${S.escape(p.title)}">
        <img class="card__image" src="${S.escape(S.imageURL(p.cover))}" alt="" width="808" height="632" loading="lazy">
      </a>
      <div class="card__row">
        <span class="card__text">
          <span class="card__title">${S.escape(p.title)}</span>
          <span class="card__meta">${S.escape(p.subtitle)}</span>
        </span>
        <button class="card__dots" type="button" aria-label="Actions for ${S.escape(p.title)}" aria-haspopup="menu" aria-expanded="false">
          <img src="assets/icon-dots.svg" width="24" height="24" alt="">
        </button>
      </div>
    </article>`).join("");
  createCard.insertAdjacentHTML("afterend", html);
}

// ----- Filters -----
const tabsEl = document.getElementById("tabs");
tabsEl.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  filter = tab.dataset.filter;
  tabsEl.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("is-active", t === tab);
    t.setAttribute("aria-selected", String(t === tab));
  });
  grid.querySelectorAll(".card").forEach((c) => {
    c.hidden = filter !== "all" && c.dataset.filter !== filter;
  });
});

// ----- Actions menu -----
function openMenu(button) {
  const card = button.closest(".card");
  menuFor = card.dataset.id;
  menuTrigger = button;
  menuEdit.href = "editor.html?id=" + encodeURIComponent(menuFor);
  menu.hidden = false;
  button.setAttribute("aria-expanded", "true");

  // Open above the ⋮ button, right edges aligned (as in the design)
  const r = button.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  let top = r.top + window.scrollY - m.height - 6;
  if (r.top - m.height - 6 < 70) top = r.bottom + window.scrollY + 6; // no room above → open below
  menu.style.top = top + "px";
  menu.style.left = Math.max(8, r.right + window.scrollX - m.width) + "px";
  menuEdit.focus();
}

function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = true;
  if (menuTrigger) menuTrigger.setAttribute("aria-expanded", "false");
}

grid.addEventListener("click", (e) => {
  const dots = e.target.closest(".card__dots");
  if (!dots) return;
  e.stopPropagation();
  if (!menu.hidden && menuTrigger === dots) closeMenu();
  else openMenu(dots);
});
document.addEventListener("click", (e) => {
  if (!menu.contains(e.target)) closeMenu();
});
window.addEventListener("resize", closeMenu);

// ----- Delete -----
menuDelete.addEventListener("click", () => {
  closeMenu();
  deleteDialog.hidden = false;
  document.body.classList.add("is-locked");
  deleteConfirm.focus();
});

function closeDialog() {
  deleteDialog.hidden = true;
  document.body.classList.remove("is-locked");
  if (menuTrigger && document.contains(menuTrigger)) menuTrigger.focus();
}

deleteDialog.addEventListener("click", (e) => {
  if (e.target.closest("[data-cancel]")) closeDialog();
});
deleteConfirm.addEventListener("click", async () => {
  if (!menuFor) return;
  deleteConfirm.disabled = true;
  deleteConfirm.textContent = "Deleting…";
  try {
    await S.remove(menuFor);
    menuFor = null;
    menuTrigger = null;
    closeDialog();
    history.replaceState(null, "", location.pathname);
    await render(); // rebuild cards and tabs (a filter may now be empty)
    showNotice("Deleted. The public site updates in about a minute.");
    createCard.focus();
  } catch (e) {
    closeDialog();
    showNotice("Could not delete the project: " + e.message, true);
  } finally {
    deleteConfirm.disabled = false;
    deleteConfirm.textContent = "Delete";
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!deleteDialog.hidden) closeDialog();
  else if (!menu.hidden) { closeMenu(); menuTrigger?.focus(); }
});

document.getElementById("logout").addEventListener("click", async () => {
  S.logout();
  location.href = "login.html";
});

render();

// storage used in the repository
S.usageMB().then((mb) => {
  const el = document.getElementById("usage");
  el.textContent = mb + " MB / 1 GB";
  el.classList.toggle("usage--warn", mb > 800);
}).catch(() => {});
