// Project editor: add/remove photos, then Publish with cover + info.
const S = window.FolioStore;
const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const editingId = params.get("id");

const state = {
  project: null,  // stored version (null for a new project)
  photos: [],     // array of path strings or Blobs
  cover: null,
  dirty: false,
};

const photosList = $("photos");
const editorCard = $("editor-card");
const photoInput = $("photo-input");

// ---------- Photos ----------
function renderPhotos() {
  photosList.innerHTML = state.photos.map((item, i) => `
    <li class="editor__photo">
      ${S.mediaHTML(item, "editor__media", (S.isVideo(item) ? "Video " : "Photo ") + (i + 1))}
      <div class="editor__photo-tools">
        <button class="photo-tool" type="button" data-move="-1" data-index="${i}" aria-label="Move up"${i === 0 ? " disabled" : ""}>&uarr;</button>
        <button class="photo-tool" type="button" data-move="1" data-index="${i}" aria-label="Move down"${i === state.photos.length - 1 ? " disabled" : ""}>&darr;</button>
        <button class="photo-tool photo-tool--danger" type="button" data-remove="${i}" aria-label="Remove">
          <img src="assets/icon-delete.svg" width="20" height="20" alt="">
        </button>
      </div>
    </li>`).join("");
  editorCard.classList.toggle("is-empty", state.photos.length === 0);
}

function markDirty() { state.dirty = true; }

document.querySelectorAll("[data-add-photo]").forEach((b) =>
  b.addEventListener("click", () => photoInput.click()));

// photos and videos are both allowed in the project body
const isMedia = (f) => f.type.startsWith("image/") || f.type.startsWith("video/");

photoInput.addEventListener("change", () => {
  const files = [...photoInput.files].filter(isMedia);
  if (!files.length) return;
  state.photos.push(...files);
  photoInput.value = "";
  markDirty();
  renderPhotos();
  photosList.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "center" });
});

photosList.addEventListener("click", (e) => {
  const rm = e.target.closest("[data-remove]");
  const mv = e.target.closest("[data-move]");
  if (rm) {
    state.photos.splice(Number(rm.dataset.remove), 1);
  } else if (mv) {
    const i = Number(mv.dataset.index);
    const j = i + Number(mv.dataset.move);
    [state.photos[i], state.photos[j]] = [state.photos[j], state.photos[i]];
  } else return;
  markDirty();
  renderPhotos();
});

// Drag & drop files onto the editor card
editorCard.addEventListener("dragover", (e) => { e.preventDefault(); editorCard.classList.add("is-drop"); });
editorCard.addEventListener("dragleave", () => editorCard.classList.remove("is-drop"));
editorCard.addEventListener("drop", (e) => {
  e.preventDefault();
  editorCard.classList.remove("is-drop");
  const files = [...e.dataTransfer.files].filter(isMedia);
  if (!files.length) return;
  state.photos.push(...files);
  markDirty();
  renderPhotos();
});

// ---------- Leave guard ----------
const leaveDialog = $("leave-dialog");
let leaveTo = "admin.html";

function guardLeave(e) {
  if (!state.dirty) return;
  e.preventDefault();
  leaveTo = e.currentTarget.getAttribute("href");
  openDialog(leaveDialog, $("leave-discard"));
}
$("back").addEventListener("click", guardLeave);
$("logo-back").addEventListener("click", guardLeave);

$("leave-discard").addEventListener("click", () => {
  state.dirty = false;
  location.href = leaveTo;
});
leaveDialog.addEventListener("click", (e) => {
  if (e.target.closest("[data-stay]")) closeDialog(leaveDialog);
});

window.addEventListener("beforeunload", (e) => {
  if (state.dirty) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- Dialog helpers ----------
let lastFocus = null;
function openDialog(dialog, focusEl) {
  lastFocus = document.activeElement;
  dialog.hidden = false;
  document.body.classList.add("is-locked");
  (focusEl || dialog.querySelector("button, input")).focus();
}
function closeDialog(dialog) {
  dialog.hidden = true;
  document.body.classList.remove("is-locked");
  lastFocus?.focus();
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!leaveDialog.hidden) closeDialog(leaveDialog);
  else if (!publishDialog.hidden) closeDialog(publishDialog);
});

// ---------- Publish ----------
const publishDialog = $("publish-dialog");
const form = $("publish-form");
const coverInput = $("cover-input");
const coverImage = $("cover-image");
const coverEmpty = $("cover-empty");
const coverReplace = $("cover-replace");
const coverDrop = $("cover-drop");
const coverError = $("cover-error");
let draftCover = null;
const titleInput = $("title");
const subtitleInput = $("subtitle");
const categoryInput = $("category");

function showCover(img) {
  draftCover = img;
  const has = !!img;
  coverImage.hidden = !has;
  coverReplace.hidden = !has;
  coverEmpty.hidden = has;
  coverDrop.classList.toggle("has-image", has);
  if (has) { coverImage.src = S.imageURL(img); coverError.hidden = true; coverDrop.classList.remove("is-invalid"); }
}

$("open-publish").addEventListener("click", () => {
  showCover(state.cover);
  titleInput.value = state.project?.title || "";
  subtitleInput.value = state.project?.subtitle || "";
  categoryInput.value = state.project?.category || "apps";
  form.querySelectorAll(".is-invalid").forEach((el) => el.classList.remove("is-invalid"));
  coverError.hidden = true;
  openDialog(publishDialog, draftCover ? titleInput : $("cover-upload"));
});

publishDialog.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) closeDialog(publishDialog);
});

$("cover-upload").addEventListener("click", () => coverInput.click());
coverReplace.addEventListener("click", () => coverInput.click());
coverInput.addEventListener("change", () => {
  const f = coverInput.files[0];
  if (f && f.type.startsWith("image/")) showCover(f);
  coverInput.value = "";
});
coverDrop.addEventListener("dragover", (e) => { e.preventDefault(); coverDrop.classList.add("is-drop"); });
coverDrop.addEventListener("dragleave", () => coverDrop.classList.remove("is-drop"));
coverDrop.addEventListener("drop", (e) => {
  e.preventDefault();
  coverDrop.classList.remove("is-drop");
  const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
  if (f) showCover(f);
});

form.addEventListener("input", (e) => e.target.classList.remove("is-invalid"));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = titleInput.value.trim();
  const subtitle = subtitleInput.value.trim();
  let ok = true;
  if (!draftCover) { ok = false; coverError.hidden = false; coverDrop.classList.add("is-invalid"); }
  if (!title) { ok = false; titleInput.classList.add("is-invalid"); }
  if (!subtitle) { ok = false; subtitleInput.classList.add("is-invalid"); }
  if (!ok) { (form.querySelector(".is-invalid") || $("cover-upload")).focus(); return; }

  const submit = form.querySelector('button[type="submit"]');
  const publishError = $("publish-error");
  publishError.hidden = true;
  submit.disabled = true;
  submit.textContent = "Publishing…";
  try {
    const saved = await S.save({
      ...(state.project || {}),
      title,
      subtitle,
      category: categoryInput.value,
      cover: draftCover,
      photos: state.photos.length ? state.photos : [draftCover],
    }, (done, total) => {
      if (total) submit.textContent = done < total ? `Uploading ${done + 1}/${total}…` : "Publishing…";
    });
    state.dirty = false;
    location.href = "admin.html#" + encodeURIComponent(saved.id);
  } catch (err) {
    publishError.textContent = "Could not publish: " + err.message;
    publishError.hidden = false;
    submit.disabled = false;
    submit.textContent = "Publish";
  }
});

// ---------- Load ----------
(async function init() {
  if (editingId) {
    let p;
    try {
      p = await S.get(editingId);
    } catch (e) {
      alert("Could not load the project: " + e.message);
      return;
    }
    if (!p) { location.replace("admin.html"); return; }
    state.project = p;
    state.photos = [...(p.photos || [])];
    state.cover = p.cover;
    document.title = "Folio — " + p.title;
  }
  renderPhotos();
})();
