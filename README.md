# Sam's Skate Maths 🛹

A fun, installable maths game (PWA) for children aged 7–9. Two games share one
character (**Sam**) and one **coin wallet**, plus a **shop** to customise Sam.

- **Catch the Bus** — telling the time & elapsed time
- **Number Pop** — quick addition & subtraction (and number bonds)
- **Skate Shop** — spend coins to customise Sam's deck, wheels, helmet, top & extras

It is a self-contained static web app (HTML/CSS/JS). No server, no build step.
It runs entirely in the browser, works offline after the first visit, and can be
"Added to Home Screen" on an iPad like a real app.

---

## Play it locally

Because it uses a service worker, open it from a local web server (not `file://`):

```bash
cd sams-skate-math
python3 -m http.server 8000
# then visit http://localhost:8000
```

---

## Deploy to GitHub Pages

The app uses **relative paths** everywhere and sets the manifest `start_url`/`scope`
to `./`, so it works from a project subfolder like
`https://USERNAME.github.io/REPO-NAME/`.

### Option A — Upload in the browser (no command line)

1. On GitHub, create a **new public repository** (e.g. `skate-maths`).
2. Click **Add file → Upload files**, then drag in **everything inside the
   `sams-skate-math` folder** — `index.html`, `styles.css`, `app.js`,
   `manifest.webmanifest`, `sw.js`, and the whole `icons/` folder. The files must
   sit at the **repository root** (not inside another folder).
3. **Commit** the files.
4. Go to **Settings → Pages**. Under *Build and deployment*, set **Source =
   Deploy from a branch**, **Branch = `main`**, **Folder = `/ (root)`**, then **Save**.
5. Wait ~1 minute. Your game is live at
   `https://USERNAME.github.io/skate-maths/`.

### Option B — Command line (`git` + `gh`)

Run these from inside the `sams-skate-math` folder, signed in to the GitHub
account that should host it:

```bash
cd sams-skate-math
git init
git add .
git commit -m "Sam's Skate Maths PWA"
gh repo create skate-maths --public --source=. --push
```

Then enable Pages (Settings → Pages → Branch `main` / `/root`), or via the API:

```bash
gh api -X POST repos/USERNAME/skate-maths/pages -f 'source[branch]=main' -f 'source[path]=/'
```

---

## Install on iPad (Add to Home Screen)

1. Open the Pages URL in **Safari**.
2. Tap the **Share** button → **Add to Home Screen**.
3. Launch it from the new icon — it runs full-screen, with no browser bars, and
   works offline.

(On Android/Chrome you'll get an "Install app" prompt instead.)

---

## Updating the app later

The service worker caches everything for offline use. After you change any file,
**bump the cache version** so returning players get the update:

- In `sw.js`, change `const CACHE = "sams-skate-maths-v1";` to `...-v2`, `-v3`, etc.

Without this, devices that already loaded the app may keep serving the old cached
version.

---

## What's inside

| File | Purpose |
|------|---------|
| `index.html` | App shell + viewport/PWA meta tags |
| `styles.css` | Flat cartoon styling, responsive layout, child-proofing |
| `app.js` | All game logic, the Sam character renderer, shop, audio, state |
| `manifest.webmanifest` | PWA manifest (name, colours, icons, `start_url: "./"`) |
| `sw.js` | Service worker — offline caching of the app shell |
| `icons/` | App icons (192, 512, 180 apple-touch, 512 maskable) |

## Notes

- **Saving:** coins and unlocked items are stored in the browser's `localStorage`,
  so progress persists on that device. It does **not** sync between devices.
- **Audio:** sounds are synthesised in the browser (no audio files) and unlock on
  the first tap. There's a mute button in the top-right.
- All feedback is gentle and encouraging — nothing scary ever happens.
