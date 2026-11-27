// Folio project store for GitHub Pages.
//
// Visitors read data/projects.json straight from the site.
// The admin edits through the GitHub API with a personal access token:
// every Publish / Delete becomes ONE commit that updates data/projects.json,
// adds new files under media/ and removes files no project uses any more.
// GitHub Pages then redeploys the site (about a minute).
//
// Media items are path strings ("assets/...", "media/...") once saved,
// or Blob/File objects while they are still being edited.

(function () {
  const CATEGORIES = { apps: "Applications", websites: "Websites", landing: "Landing pages" };
  const DATA_PATH = "data/projects.json";
  const TOKEN_KEY = "folio-gh-token";
  const MAX_UPLOAD_MB = 25;
  const TYPES = {
    "image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp",
    "image/avif": ".avif", "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
  };

  // ----- where the data lives
  const CFG = Object.assign(
    { owner: "", repo: "", branch: "main", api: "https://api.github.com", raw: "https://raw.githubusercontent.com" },
    window.FOLIO_CONFIG || {});
  if (!CFG.owner || !CFG.repo) {
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
    if (m) {
      const seg = location.pathname.split("/")[1] || "";
      CFG.owner = CFG.owner || m[1];
      CFG.repo = CFG.repo || (seg && !seg.includes(".") ? seg : m[1] + ".github.io");
    }
  }
  const REPO = () => {
    if (!CFG.owner || !CFG.repo) {
      throw new Error("Unknown GitHub repository. Fill in owner and repo in site-config.js.");
    }
    return `/repos/${encodeURIComponent(CFG.owner)}/${encodeURIComponent(CFG.repo)}`;
  };
  const isAdminPage = /(admin|editor)\.html$/.test(location.pathname);

  // ----- GitHub API
  const token = () => localStorage.getItem(TOKEN_KEY) || "";

  async function gh(method, path, body, { raw = false, tok = token() } = {}) {
    let res;
    try {
      res = await fetch(CFG.api + path, {
        method,
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + tok,
          Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new Error("GitHub is not reachable. Check your internet connection.");
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(
        res.status === 401 ? "The GitHub token is invalid or expired. Log in again." :
        res.status === 403 || res.status === 404 ? "No access to the repository with this token (" + res.status + ")." :
        data.message || "GitHub request failed (" + res.status + ")");
      err.status = res.status;
      if (res.status === 401 && isAdminPage) {
        localStorage.removeItem(TOKEN_KEY);
        location.href = "login.html?next=" + encodeURIComponent(location.pathname.split("/").pop() + location.search);
      }
      throw err;
    }
    if (res.status === 204) return null;
    return raw ? res.text() : res.json();
  }

  async function readList(ref) {
    try {
      const text = await gh("GET", `${REPO()}/contents/${DATA_PATH}?ref=${encodeURIComponent(ref)}`, null, { raw: true });
      return JSON.parse(text);
    } catch (e) {
      if (e.status === 404) return [];
      throw e;
    }
  }

  const sortNewest = (list) => list.sort((a, b) => b.createdAt - a.createdAt);
  const isBlob = (x) => typeof Blob !== "undefined" && x instanceof Blob;
  const mediaRefs = (list) => new Set(list.flatMap((p) => [p.cover, ...(p.photos || [])]).filter((x) => typeof x === "string" && x.startsWith("media/")));
  const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n / 2))].map((b) => b.toString(16).padStart(2, "0")).join("");

  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] || "");
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  // One commit: mutate(list) -> {list, result}; files = extra tree entries (new media).
  async function commit(message, mutate, files = []) {
    for (let attempt = 0; ; attempt++) {
      const ref = await gh("GET", `${REPO()}/git/ref/heads/${encodeURIComponent(CFG.branch)}`);
      const head = ref.object.sha;
      const list = await readList(head);
      const { list: next, result } = mutate(list);
      const keep = mediaRefs(next);
      const removed = [...mediaRefs(list)].filter((p) => !keep.has(p));
      const base = await gh("GET", `${REPO()}/git/commits/${head}`);
      const tree = await gh("POST", `${REPO()}/git/trees`, {
        base_tree: base.tree.sha,
        tree: [
          { path: DATA_PATH, mode: "100644", type: "blob", content: JSON.stringify(sortNewest(next), null, 2) + "\n" },
          ...files,
          ...removed.map((path) => ({ path, mode: "100644", type: "blob", sha: null })),
        ],
      });
      const c = await gh("POST", `${REPO()}/git/commits`, { message, tree: tree.sha, parents: [head] });
      try {
        await gh("PATCH", `${REPO()}/git/refs/heads/${encodeURIComponent(CFG.branch)}`, { sha: c.sha, force: false });
        return result;
      } catch (e) {
        // someone else committed meanwhile: redo on top of the new state
        if (e.status === 422 && attempt < 2) continue;
        throw e;
      }
    }
  }

  const urlCache = new WeakMap();

  window.FolioStore = {
    CATEGORIES,
    config: CFG,

    // Public pages: the deployed file (revalidated, so it is never stale in the browser cache).
    async list() {
      const res = await fetch(DATA_PATH, { cache: "no-cache" });
      if (!res.ok) throw new Error("Could not load projects (" + res.status + ")");
      return sortNewest(await res.json());
    },

    // Admin: the latest committed version, even before GitHub Pages has redeployed.
    async adminList() {
      return sortNewest(await readList(CFG.branch));
    },

    async get(id) {
      return (await this.adminList()).find((p) => p.id === id);
    },

    // Uploads new media as blobs, then commits the project. onProgress(done, total).
    async save(project, onProgress) {
      const items = [project.cover, ...(project.photos || [])];
      const blobs = [...new Set(items.filter(isBlob))];
      for (const b of blobs) {
        if (!TYPES[b.type]) throw new Error(`"${b.name || "file"}" has an unsupported type. Use PNG, JPEG, GIF, WebP, AVIF, MP4, WebM or MOV.`);
        if (b.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`"${b.name || "file"}" is larger than ${MAX_UPLOAD_MB} MB.`);
      }
      const uploaded = new Map();
      const files = [];
      let done = 0;
      onProgress?.(0, blobs.length);
      for (const b of blobs) {
        const blob = await gh("POST", `${REPO()}/git/blobs`, { content: await toBase64(b), encoding: "base64" });
        const path = "media/" + randomHex(32) + TYPES[b.type];
        uploaded.set(b, path);
        files.push({ path, mode: "100644", type: "blob", sha: blob.sha });
        onProgress?.(++done, blobs.length);
      }
      const resolve = (x) => (isBlob(x) ? uploaded.get(x) : x);
      const now = Date.now();
      const data = {
        title: String(project.title || "").trim(),
        subtitle: String(project.subtitle || "").trim(),
        viewerTitle: project.viewerTitle || null,
        category: project.category,
        cover: resolve(project.cover),
        photos: (project.photos || []).map(resolve),
      };
      if (!data.photos.length) data.photos = [data.cover];
      return commit(
        (project.id ? "Update" : "Add") + " project: " + data.title,
        (list) => {
          const i = project.id ? list.findIndex((p) => p.id === project.id) : -1;
          if (project.id && i < 0) throw new Error("This project was deleted meanwhile.");
          const saved = i >= 0
            ? { ...list[i], ...data, updatedAt: now }
            : { id: "p-" + randomHex(12), ...data, createdAt: now, updatedAt: now };
          const next = list.slice();
          if (i >= 0) next[i] = saved; else next.push(saved);
          return { list: next, result: saved };
        },
        files);
    },

    async remove(id) {
      return commit("Delete project " + id, (list) => {
        const p = list.find((x) => x.id === id);
        return { list: list.filter((x) => x.id !== id), result: p };
      });
    },

    // ----- auth: whoever has a token with write access to the repository is the admin
    me() {
      return !!token();
    },
    async login(tok) {
      tok = String(tok || "").trim();
      if (!tok) throw new Error("Paste the token.");
      const repo = await gh("GET", REPO(), null, { tok });
      if (!repo.permissions || !repo.permissions.push) {
        throw new Error("This token can read but not change the repository. Give it Contents: Read and write.");
      }
      localStorage.setItem(TOKEN_KEY, tok);
    },
    logout() {
      localStorage.removeItem(TOKEN_KEY);
    },
    // repository size in MB (GitHub updates it with some delay)
    async usageMB() {
      const repo = await gh("GET", REPO());
      return Math.round((repo.size || 0) / 102.4) / 10;
    },

    // stored item -> something <img src> can use. The admin sees new files right away
    // through raw.githubusercontent.com; visitors get them from the deployed site.
    imageURL(img) {
      if (!img) return "";
      if (typeof img === "string") {
        if (isAdminPage && img.startsWith("media/") && CFG.owner && CFG.repo) {
          return `${CFG.raw}/${CFG.owner}/${CFG.repo}/${CFG.branch}/${img}`;
        }
        return img;
      }
      if (!urlCache.has(img)) urlCache.set(img, URL.createObjectURL(img));
      return urlCache.get(img);
    },

    isVideo(item) {
      if (!item) return false;
      if (typeof item === "string") return /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(item);
      return (item.type || "").startsWith("video/");
    },

    mediaHTML(item, className, alt) {
      const src = this.escape(this.imageURL(item));
      return this.isVideo(item)
        ? `<video class="${className}" src="${src}" autoplay muted loop playsinline preload="metadata" aria-label="${this.escape(alt)}"></video>`
        : `<img class="${className}" src="${src}" alt="${this.escape(alt)}">`;
    },

    // ----- filtering by the middle part of the subtitle
    filterLabel(p) {
      const parts = String(p.subtitle || "").split(/\s*[·•|]\s*/);
      return parts.length > 1 ? parts[1].trim() : "";
    },
    filterKey(p) {
      return this.filterLabel(p).toLowerCase();
    },
    tabsHTML(projects, active) {
      const seen = new Map();
      projects.forEach((p) => {
        const key = this.filterKey(p);
        if (key && !seen.has(key)) seen.set(key, this.filterLabel(p));
      });
      if (active !== "all" && !seen.has(active)) active = "all";
      const tab = (key, label) => {
        const on = key === active;
        return `<button class="tab${on ? " is-active" : ""}" role="tab" aria-selected="${on}" data-filter="${this.escape(key)}">${this.escape(label)}</button>`;
      };
      return { active, html: tab("all", "All") + [...seen].map(([k, l]) => tab(k, l)).join("") };
    },

    escape(s) {
      return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
  };
})();
