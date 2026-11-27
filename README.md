# Folio

Portfolio site on GitHub Pages with a built-in admin panel.

- `index.html`, `projects.html` — public site; projects are read from `data/projects.json`.
- `admin.html`, `editor.html` — admin panel. Log in with a GitHub fine-grained token that has
  **Contents: Read and write** on this repository. Every publish is one commit that updates
  `data/projects.json` and adds/removes files in `media/`.
- `site-config.js` — only needed with a custom domain (set `owner` and `repo`).
