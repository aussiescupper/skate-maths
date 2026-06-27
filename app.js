/* ==========================================================================
   Sam's Skate Maths — single-file app logic
   Two games (Catch the Bus, Number Pop) share one wallet + one Sam character.
   No build step, no server. Runs entirely in the browser.
   ========================================================================== */
(function () {
  "use strict";

  /* ----------------------------------------------------------------------
     Small helpers
     ---------------------------------------------------------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const app = $("#app");
  const fxLayer = $("#fx-layer");

  const randInt = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
  const randChoice = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pad2 = (n) => String(n).padStart(2, "0");
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  let uidCounter = 0;
  const uid = () => "u" + (++uidCounter);

  /* ----------------------------------------------------------------------
     Time helpers (12-hour, child friendly — no am/pm)
     ---------------------------------------------------------------------- */
  const fmtTime = (h, m) => h + ":" + pad2(m);
  // Add minutes to an (h, m) time and return [h, m] on a 12-hour wheel.
  function addTime(h, m, delta) {
    let t = (((h % 12) * 60 + m + delta) % 720 + 720) % 720;
    let hh = Math.floor(t / 60);
    if (hh === 0) hh = 12;
    return [hh, t % 60];
  }

  /* ----------------------------------------------------------------------
     Persistent state (localStorage)
     ---------------------------------------------------------------------- */
  const SAVE_KEY = "sams-skate-maths:v1";
  const DEFAULT_EQUIPPED = {
    deck: "deck-classic",
    wheels: "wheels-standard",
    top: "top-tee",
    helmet: "helmet-none",
    extra: "extra-none",
  };
  const DEFAULT_OWNED = [
    "deck-classic", "wheels-standard", "top-tee", "helmet-none", "extra-none",
  ];

  function loadState() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { s = {}; }
    return {
      coins: Number.isFinite(s.coins) ? s.coins : 0,
      owned: Array.isArray(s.owned) ? Array.from(new Set([...DEFAULT_OWNED, ...s.owned])) : DEFAULT_OWNED.slice(),
      equipped: Object.assign({}, DEFAULT_EQUIPPED, s.equipped || {}),
      muted: !!s.muted,
      bestStreak: s.bestStreak || 0,
      bestScore: s.bestScore || 0,
    };
  }
  function saveState() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  const state = loadState();

  /* ----------------------------------------------------------------------
     Audio — synthesised with the Web Audio API, unlocked on first tap.
     ---------------------------------------------------------------------- */
  const Audio = (function () {
    let ctx = null;
    let unlocked = false;

    function ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === "suspended") ctx.resume();
      return ctx;
    }
    function unlock() {
      if (unlocked) return;
      const c = ensure();
      if (c) {
        // play a near-silent blip to satisfy mobile autoplay rules
        const o = c.createOscillator(), g = c.createGain();
        g.gain.value = 0.0001;
        o.connect(g); g.connect(c.destination);
        o.start(); o.stop(c.currentTime + 0.02);
        unlocked = true;
      }
    }
    function tone(freq, start, dur, type, vol) {
      if (state.muted) return;
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime + start;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.18, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    }
    const sounds = {
      click:  () => tone(420, 0, 0.07, "triangle", 0.12),
      coin:   () => { tone(990, 0, 0.09, "square", 0.12); tone(1480, 0.07, 0.12, "square", 0.12); },
      correct:() => { tone(523, 0, 0.1, "triangle", 0.16); tone(659, 0.09, 0.1, "triangle", 0.16); tone(784, 0.18, 0.16, "triangle", 0.16); },
      wrong:  () => { tone(196, 0, 0.18, "sine", 0.14); tone(165, 0.08, 0.18, "sine", 0.12); },
      pop:    () => { tone(740, 0, 0.06, "square", 0.16); tone(1200, 0.04, 0.08, "sine", 0.10); },
      fizz:   () => { tone(330, 0, 0.16, "sawtooth", 0.07); tone(220, 0.08, 0.18, "sawtooth", 0.06); },
      bonus:  () => { [523,659,784,1047].forEach((f,i)=>tone(f, i*0.08, 0.14, "triangle", 0.16)); },
      cheer:  () => { [523,659,784,1047,1319].forEach((f,i)=>tone(f, i*0.07, 0.18, "triangle", 0.16)); },
    };
    function play(name) { if (sounds[name]) sounds[name](); }
    return { unlock, play, ensure };
  })();

  /* ----------------------------------------------------------------------
     Mute button
     ---------------------------------------------------------------------- */
  const muteBtn = $("#mute-btn");
  function refreshMute() {
    muteBtn.textContent = state.muted ? "🔇" : "🔊";
    muteBtn.setAttribute("aria-label", state.muted ? "Unmute sound" : "Mute sound");
  }
  muteBtn.addEventListener("click", () => {
    state.muted = !state.muted;
    saveState();
    refreshMute();
    if (!state.muted) Audio.play("click");
  });
  refreshMute();

  // Unlock audio on the very first interaction anywhere.
  function firstTouchUnlock() {
    Audio.unlock();
    window.removeEventListener("pointerdown", firstTouchUnlock);
    window.removeEventListener("touchstart", firstTouchUnlock);
    window.removeEventListener("click", firstTouchUnlock);
  }
  window.addEventListener("pointerdown", firstTouchUnlock, { passive: true });
  window.addEventListener("touchstart", firstTouchUnlock, { passive: true });
  window.addEventListener("click", firstTouchUnlock);

  /* ----------------------------------------------------------------------
     Coins + reward FX
     ---------------------------------------------------------------------- */
  function refreshCoinDisplays() {
    document.querySelectorAll(".js-coin-value").forEach((el) => {
      el.textContent = state.coins;
    });
  }
  function spawnCoinFx(text, anchor) {
    const node = document.createElement("div");
    node.className = "coin-fx";
    node.textContent = text;
    let left = window.innerWidth / 2 - 20 + randInt(-30, 30);
    let top = window.innerHeight * 0.32;
    if (anchor && anchor.getBoundingClientRect) {
      const r = anchor.getBoundingClientRect();
      left = r.left + r.width / 2 - 20;
      top = r.top - 8;
    }
    node.style.left = left + "px";
    node.style.top = top + "px";
    fxLayer.appendChild(node);
    setTimeout(() => node.remove(), 1000);
  }
  // Add coins to the shared wallet. `bonus` shows a special popup + sound.
  function addCoins(n, opts) {
    opts = opts || {};
    state.coins += n;
    saveState();
    refreshCoinDisplays();
    if (opts.bonus) {
      Audio.play("bonus");
      spawnCoinFx("+" + n + " " + (opts.label || "BONUS!"));
    } else {
      Audio.play("coin");
      spawnCoinFx("+" + n);
    }
  }

  /* ----------------------------------------------------------------------
     SAM — the shared character, drawn as a layered flat-style SVG.
     ---------------------------------------------------------------------- */
  const DECKS = {
    "deck-classic": { kind: "solid", fill: "#3a7bd5" },
    "deck-red":     { kind: "solid", fill: "#ff5a5a" },
    "deck-green":   { kind: "solid", fill: "#36c46a" },
    "deck-pink":    { kind: "solid", fill: "#ff6ea8" },
    "deck-stars":   { kind: "stars", fill: "#6c4bd1" },
    "deck-galaxy":  { kind: "stars", fill: "#1b1f3a" },
    "deck-flames":  { kind: "flames", fill: "#ff8a3d" },
    "deck-checker": { kind: "checker", fill: "#ffffff" },
    "deck-rainbow": { kind: "rainbow" },
  };
  const WHEELS = {
    "wheels-standard": { fill: "#2f3645" },
    "wheels-blue":     { fill: "#2bb3ff" },
    "wheels-green":    { fill: "#7bd66a" },
    "wheels-pink":     { fill: "#ff6ea8" },
    "wheels-glow":     { fill: "#5ffbf1", glow: true },
    "wheels-fire":     { fill: "#ff8a3d", glow: true },
  };
  const TOPS = {
    "top-tee":     { kind: "tee", a: "#ff5a5a", b: "#fffdf5" },
    "top-hoodie":  { kind: "hoodie", fill: "#36c46a" },
    "top-hero":    { kind: "hero", fill: "#2b6cff", emblem: "#ffd23f" },
    "top-stars":   { kind: "stars", fill: "#6c4bd1" },
    "top-rainbow": { kind: "rainbow" },
  };
  const HELMETS = {
    "helmet-none":  null,
    "helmet-red":   "#ff5a5a",
    "helmet-blue":  "#2bb3ff",
    "helmet-green": "#36c46a",
    "helmet-gold":  "#ffce3a",
  };

  function samMarkup(eq) {
    eq = eq || state.equipped;
    const id = uid();
    const ink = "#1f2a44";
    const skin = "#ffd9b3";
    const hair = "#e3c05a";
    const deck = DECKS[eq.deck] || DECKS["deck-classic"];
    const wheel = WHEELS[eq.wheels] || WHEELS["wheels-standard"];
    const top = TOPS[eq.top] || TOPS["top-tee"];
    const helmet = HELMETS[eq.helmet];
    const extra = eq.extra;

    // ---- defs (deck pattern fills) ----
    let defs = "";
    let deckFill = "#3a7bd5";
    let deckOverlay = "";
    if (deck.kind === "solid" || deck.kind === "stars" || deck.kind === "flames" || deck.kind === "checker") {
      deckFill = deck.fill;
    }
    if (deck.kind === "rainbow") {
      defs += `<linearGradient id="rb-${id}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#ff5a5a"/><stop offset="0.25" stop-color="#ff8a3d"/>
        <stop offset="0.45" stop-color="#ffd23f"/><stop offset="0.65" stop-color="#36c46a"/>
        <stop offset="0.85" stop-color="#2bb3ff"/><stop offset="1" stop-color="#9b6cff"/></linearGradient>`;
      deckFill = `url(#rb-${id})`;
    }
    if (deck.kind === "stars") {
      deckOverlay = [60, 90, 120, 150].map((x) =>
        `<circle cx="${x}" cy="212" r="3.2" fill="#fff"/>`).join("");
    }
    if (deck.kind === "flames") {
      deckOverlay = [62, 92, 122, 152].map((x) =>
        `<path d="M${x} 216 q4 -10 0 -14 q7 4 5 14 z" fill="#ff5a5a"/>`).join("");
    }
    if (deck.kind === "checker") {
      const sq = [];
      for (let i = 0; i < 10; i++) {
        sq.push(`<rect x="${46 + i * 11}" y="${i % 2 === 0 ? 205 : 211.5}" width="11" height="6.5" fill="#1f2a44"/>`);
      }
      deckOverlay = sq.join("");
    }
    if (wheel.glow) {
      defs += `<filter id="gl-${id}" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="3.5" result="b"/><feMerge>
        <feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    }

    // ---- cape (extra, behind everything) ----
    let cape = "";
    if (extra === "extra-cape") {
      cape = `<path d="M82 118 C 50 140, 40 185, 58 205 C 70 175, 86 160, 96 150 Z"
        fill="#ff3d6e" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`;
    }

    // ---- skateboard ----
    const wheelGlow = wheel.glow ? `filter="url(#gl-${id})"` : "";
    const board = `
      <g ${wheelGlow}>
        <ellipse cx="68" cy="223" rx="11" ry="9" fill="${wheel.fill}" stroke="${ink}" stroke-width="4"/>
        <ellipse cx="132" cy="223" rx="11" ry="9" fill="${wheel.fill}" stroke="${ink}" stroke-width="4"/>
      </g>
      <rect x="42" y="205" width="116" height="13" rx="6.5" fill="${deckFill}" stroke="${ink}" stroke-width="4"/>
      ${deckOverlay}`;

    // ---- legs + shoes ----
    const pants = "#34507a";
    const legs = `
      <path d="M88 158 L80 200 L92 200 L98 160 Z" fill="${pants}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M112 158 L122 200 L134 200 L122 160 Z" fill="${pants}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
      <ellipse cx="84" cy="203" rx="13" ry="7" fill="#ffffff" stroke="${ink}" stroke-width="4"/>
      <ellipse cx="126" cy="203" rx="13" ry="7" fill="#ffffff" stroke="${ink}" stroke-width="4"/>`;

    // ---- body / shirt ----
    let body = "";
    let arms = "";
    const torso = `M74 120 Q100 112 126 120 L130 162 Q100 170 70 162 Z`;
    let bodyFill;
    if (top.kind === "tee") {
      bodyFill = top.a;
      body = `
        <path d="${torso}" fill="${top.a}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
        <rect x="71" y="134" width="58" height="9" fill="${top.b}"/>
        <rect x="71" y="150" width="58" height="9" fill="${top.b}"/>`;
    } else if (top.kind === "hoodie") {
      bodyFill = top.fill;
      body = `
        <path d="${torso}" fill="${top.fill}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M82 118 Q100 132 118 118 Q112 108 100 108 Q88 108 82 118 Z" fill="#2aa358" stroke="${ink}" stroke-width="3"/>
        <line x1="96" y1="130" x2="96" y2="150" stroke="${ink}" stroke-width="3"/>
        <line x1="104" y1="130" x2="104" y2="150" stroke="${ink}" stroke-width="3"/>`;
    } else if (top.kind === "hero") {
      bodyFill = top.fill;
      body = `
        <path d="${torso}" fill="${top.fill}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M100 128 l4 8 9 0 -7 6 3 9 -9 -5 -9 5 3 -9 -7 -6 9 0 z" fill="${top.emblem}" stroke="${ink}" stroke-width="2"/>`;
    } else if (top.kind === "stars") {
      bodyFill = top.fill;
      const dots = [[84,134],[112,138],[97,150],[120,157],[78,153]].map(([x,y]) =>
        `<circle cx="${x}" cy="${y}" r="3.2" fill="#fff"/>`).join("");
      body = `
        <path d="${torso}" fill="${top.fill}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
        ${dots}`;
    } else { // rainbow
      const rgid = "tr-" + id;
      defs += `<linearGradient id="${rgid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ff5a5a"/><stop offset="0.3" stop-color="#ffd23f"/>
        <stop offset="0.6" stop-color="#36c46a"/><stop offset="1" stop-color="#9b6cff"/></linearGradient>`;
      bodyFill = `url(#${rgid})`;
      body = `<path d="${torso}" fill="url(#${rgid})" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`;
    }
    // sleeves match the shirt (use a solid colour when the shirt is a gradient)
    const sleeve = (top.kind === "rainbow") ? "#9b6cff" : bodyFill;
    // Arms: right arm raised (cheerful), left arm relaxed.
    arms = `
      <path d="M76 124 Q58 130 50 116" fill="none" stroke="${sleeve}" stroke-width="11" stroke-linecap="round"/>
      <circle cx="48" cy="113" r="7" fill="${skin}" stroke="${ink}" stroke-width="3.5"/>
      <path d="M124 124 Q145 128 150 150" fill="none" stroke="${sleeve}" stroke-width="11" stroke-linecap="round"/>
      <circle cx="151" cy="153" r="7" fill="${skin}" stroke="${ink}" stroke-width="3.5"/>`;

    // ---- neck + head ----
    const neck = `<rect x="93" y="108" width="14" height="14" rx="4" fill="${skin}" stroke="${ink}" stroke-width="3.5"/>`;
    const head = `
      <circle cx="74" cy="84" r="6" fill="${skin}" stroke="${ink}" stroke-width="3"/>
      <circle cx="126" cy="84" r="6" fill="${skin}" stroke="${ink}" stroke-width="3"/>
      <circle cx="100" cy="84" r="30" fill="${skin}" stroke="${ink}" stroke-width="4"/>`;

    // ---- hair (hidden under a helmet) ----
    let hairMarkup = "";
    if (!helmet) {
      hairMarkup = `
        <path d="M72 76 Q70 50 100 50 Q130 50 128 76 Q120 64 108 66 Q104 58 96 64 Q86 58 84 68 Q78 64 72 76 Z"
          fill="${hair}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`;
    }

    // ---- face ----
    const hasShades = extra === "extra-sunglasses";
    let eyes = "";
    if (hasShades) {
      eyes = `
        <g stroke="${ink}" stroke-width="3.5">
          <rect x="80" y="78" width="16" height="11" rx="4" fill="#1f2a44"/>
          <rect x="104" y="78" width="16" height="11" rx="4" fill="#1f2a44"/>
          <line x1="96" y1="82" x2="104" y2="82"/>
        </g>`;
    } else {
      eyes = `
        <g>
          <circle cx="89" cy="82" r="6.5" fill="#fff" stroke="${ink}" stroke-width="2.5"/>
          <circle cx="111" cy="82" r="6.5" fill="#fff" stroke="${ink}" stroke-width="2.5"/>
          <circle cx="90" cy="83" r="3.6" fill="#2bb3ff"/>
          <circle cx="112" cy="83" r="3.6" fill="#2bb3ff"/>
          <circle cx="91" cy="82" r="1.4" fill="#13243f"/>
          <circle cx="113" cy="82" r="1.4" fill="#13243f"/>
        </g>`;
    }
    const face = `
      ${eyes}
      <circle cx="80" cy="94" r="4" fill="#ff9aa6" opacity="0.7"/>
      <circle cx="120" cy="94" r="4" fill="#ff9aa6" opacity="0.7"/>
      <path d="M88 98 Q100 110 112 98" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;

    // ---- helmet ----
    let helmetMarkup = "";
    if (helmet) {
      helmetMarkup = `
        <path d="M68 80 Q70 48 100 48 Q130 48 132 80 Z" fill="${helmet}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>
        <path d="M68 80 Q100 70 132 80" fill="none" stroke="${ink}" stroke-width="4"/>
        <rect x="96" y="46" width="8" height="10" rx="3" fill="#fff" stroke="${ink}" stroke-width="2"/>`;
    }

    // ---- bowtie (extra, sits at the collar) ----
    let bowtie = "";
    if (extra === "extra-bowtie") {
      bowtie = `<g stroke="${ink}" stroke-width="2.5" stroke-linejoin="round">
        <path d="M100 117 L87 110 L87 124 Z" fill="#ff3d6e"/>
        <path d="M100 117 L113 110 L113 124 Z" fill="#ff3d6e"/>
        <circle cx="100" cy="117" r="3.6" fill="#c9295a"/></g>`;
    }

    return `<svg class="sam-svg" viewBox="0 0 200 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sam on a skateboard">
      <defs>${defs}</defs>
      <ellipse cx="100" cy="232" rx="66" ry="7" fill="rgba(31,42,68,0.18)"/>
      ${cape}
      ${board}
      ${legs}
      ${arms}
      ${body}
      ${neck}
      ${bowtie}
      ${head}
      ${hairMarkup}
      ${helmetMarkup}
      ${face}
    </svg>`;
  }

  /* ----------------------------------------------------------------------
     Clock SVG (analogue face). showHands=false draws a blank "??" face.
     ---------------------------------------------------------------------- */
  function clockMarkup(h, m, showHands) {
    const ink = "#1f2a44";
    let nums = "";
    for (let n = 1; n <= 12; n++) {
      const a = (n * 30) * Math.PI / 180;
      const x = 100 + 70 * Math.sin(a);
      const y = 100 - 70 * Math.cos(a) + 7;
      nums += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="18" font-weight="800" text-anchor="middle" fill="${ink}">${n}</text>`;
    }
    let ticks = "";
    for (let n = 0; n < 12; n++) {
      const a = (n * 30) * Math.PI / 180;
      const x1 = 100 + 86 * Math.sin(a), y1 = 100 - 86 * Math.cos(a);
      const x2 = 100 + 92 * Math.sin(a), y2 = 100 - 92 * Math.cos(a);
      ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${ink}" stroke-width="3"/>`;
    }
    let hands = "";
    if (showHands) {
      const minAngle = m * 6;
      const hourAngle = (h % 12) * 30 + m * 0.5;
      hands = `
        <g transform="rotate(${hourAngle} 100 100)">
          <rect x="96" y="56" width="8" height="50" rx="4" fill="${ink}"/>
        </g>
        <g transform="rotate(${minAngle} 100 100)">
          <rect x="97.5" y="30" width="5" height="74" rx="2.5" fill="#ff5a5a" stroke="${ink}" stroke-width="1.5"/>
        </g>
        <circle cx="100" cy="100" r="6" fill="${ink}"/>`;
    } else {
      hands = `<text x="100" y="118" font-size="34" font-weight="900" text-anchor="middle" fill="#c0c6d0">?</text>`;
    }
    return `<svg class="clock-face" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Clock face">
      <circle cx="100" cy="100" r="96" fill="#fffdf5" stroke="${ink}" stroke-width="6"/>
      <circle cx="100" cy="100" r="96" fill="none" stroke="#ffd23f" stroke-width="3" opacity="0.6"/>
      ${ticks}${nums}${hands}
    </svg>`;
  }

  /* ----------------------------------------------------------------------
     Router — swap screens, run a cleanup hook for the screen we leave.
     ---------------------------------------------------------------------- */
  let cleanup = null;
  function show(renderFn) {
    if (typeof cleanup === "function") { try { cleanup(); } catch (e) {} }
    cleanup = null;
    app.innerHTML = "";
    const node = renderFn();
    if (node) app.appendChild(node);
    refreshCoinDisplays();
  }
  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function coinPill() {
    return `<span class="coin-pill"><svg class="coin-icon" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#ffce3a" stroke="#1f2a44" stroke-width="3"/><circle cx="20" cy="20" r="12" fill="none" stroke="#e8a200" stroke-width="3"/><text x="20" y="27" font-size="16" font-weight="900" text-anchor="middle" fill="#e8a200">$</text></svg><span class="js-coin-value">${state.coins}</span></span>`;
  }
  function backBtn(label) {
    const b = el("button", "btn btn-ghost btn-back", (label || "🏠 Home"));
    b.type = "button";
    b.addEventListener("click", () => { Audio.play("click"); show(HomeScreen); });
    return b;
  }

  /* ======================================================================
     HOME SCREEN
     ====================================================================== */
  function HomeScreen() {
    const s = el("section", "screen home");
    s.innerHTML = `
      <div class="home__top">${coinPill()}</div>
      <h1 class="title home__title">Skate Maths</h1>
      <div class="home__sam">${samMarkup()}</div>
      <div class="home__menu">
        <button class="btn btn-big btn-go" data-go="bus">🚌 Catch the Bus</button>
        <button class="btn btn-big btn-pop" data-go="pop">🫧 Number Pop</button>
        <button class="btn btn-big btn-shop" data-go="shop">🛹 Skate Shop</button>
      </div>`;
    s.querySelector('[data-go="bus"]').addEventListener("click", () => { Audio.play("click"); show(() => BusLevelScreen(1)); });
    s.querySelector('[data-go="pop"]').addEventListener("click", () => { Audio.play("click"); show(PopLevelScreen); });
    s.querySelector('[data-go="shop"]').addEventListener("click", () => { Audio.play("click"); show(ShopScreen); });
    return s;
  }

  /* ======================================================================
     GAME 1 — CATCH THE BUS
     ====================================================================== */

  // --- question generators ---------------------------------------------
  const FIVES = [0,5,10,15,20,25,30,35,40,45,50,55];

  function optionsFrom(correct, makeWrong, count) {
    const set = new Set([correct]);
    let guard = 0;
    while (set.size < count && guard < 60) {
      set.add(makeWrong());
      guard++;
    }
    return shuffle(Array.from(set));
  }

  function qReadClock() {
    const h = randInt(1, 12), m = randChoice(FIVES);
    const correct = fmtTime(h, m);
    const opts = optionsFrom(correct, () => {
      const r = randInt(0, 3);
      if (r === 0) return fmtTime(h, randChoice(FIVES));
      if (r === 1) return fmtTime(addTime(h, m, 60)[0], m);
      if (r === 2) { const [hh, mm] = addTime(h, m, randChoice([-5,5,-10,10])); return fmtTime(hh, mm); }
      return fmtTime(m % 12 === 0 ? 12 : m % 12, h * 5 % 60); // swapped-ish
    }, 4);
    return {
      type: 1, text: "What time is it?",
      clock: { h, m, showHands: true }, showDigital: false,
      answer: correct, options: opts,
      hint: "The little hand points to the hour. The big hand points to the minutes — count them in 5s.",
    };
  }

  function qMinutesUntil() {
    const nowH = randInt(2, 11), nowM = randChoice(FIVES);
    const gap = randChoice([5, 10, 15, 20, 25, 30]);
    const [busH, busM] = addTime(nowH, nowM, gap);
    const correct = String(gap);
    const opts = optionsFrom(correct, () => String(randChoice([5,10,15,20,25,30,35,40].filter((v) => v !== gap))), 4);
    return {
      type: 2, text: `The bus leaves at ${fmtTime(busH, busM)}. It is ${fmtTime(nowH, nowM)} now. How many minutes until it leaves?`,
      clock: { h: nowH, m: nowM, showHands: true }, showDigital: true,
      answer: correct, options: opts, unit: " min",
      hint: `Count on from ${fmtTime(nowH, nowM)} in 5s until you reach ${fmtTime(busH, busM)}.`,
    };
  }

  function qElapsedCrossHour() {
    const nowH = randInt(2, 10), nowM = randChoice([40, 45, 50, 55]);
    const busM = randChoice([5, 10, 15, 20, 25]);
    const [busH] = addTime(nowH, 0, 60);
    const wait = (60 - nowM) + busM;
    const correct = String(wait);
    const opts = optionsFrom(correct, () => String(clamp(wait + randChoice([-15,-10,-5,5,10,15]), 5, 59)), 4);
    return {
      type: 3, text: `It is ${fmtTime(nowH, nowM)}. The bus comes at ${fmtTime(busH, busM)}. How long to wait?`,
      clock: { h: nowH, m: nowM, showHands: true }, showDigital: true,
      answer: correct, options: opts, unit: " min",
      hint: `First count up to ${fmtTime(busH, 0)} (that's ${60 - nowM} min), then add ${busM} more.`,
    };
  }

  function qFinishTime() {
    const nowH = randInt(2, 10), nowM = randChoice(FIVES);
    const dur = randChoice([10, 15, 20, 25, 30, 45]);
    const [arrH, arrM] = addTime(nowH, nowM, dur);
    const correct = fmtTime(arrH, arrM);
    const opts = optionsFrom(correct, () => {
      const r = randInt(0, 2);
      if (r === 0) { const [h2, m2] = addTime(nowH, nowM, dur + randChoice([-10,-5,5,10])); return fmtTime(h2, m2); }
      if (r === 1) return fmtTime(addTime(arrH, arrM, 60)[0], arrM);
      return fmtTime(arrH, randChoice(FIVES));
    }, 4);
    return {
      type: 4, text: `It takes ${dur} minutes to get there. It is ${fmtTime(nowH, nowM)} now. What time will you arrive?`,
      clock: { h: nowH, m: nowM, showHands: true }, showDigital: true,
      answer: correct, options: opts,
      hint: `Add ${dur} minutes to ${fmtTime(nowH, nowM)}. Count on in 5s or 10s.`,
    };
  }

  // Build the ordered list of question types for a journey, by level.
  function busJourneyTypes(level, total) {
    const seq = [];
    for (let i = 0; i < total; i++) {
      const frac = i / (total - 1);
      let pool;
      if (level <= 1) pool = frac < 0.5 ? [1, 2] : [2, 1];
      else if (level === 2) pool = frac < 0.33 ? [1, 2] : (frac < 0.7 ? [2, 3] : [3, 4]);
      else pool = frac < 0.25 ? [2] : (frac < 0.55 ? [3] : [4]);
      seq.push(randChoice(pool));
    }
    return seq;
  }
  function makeBusQuestion(type) {
    if (type === 1) return qReadClock();
    if (type === 2) return qMinutesUntil();
    if (type === 3) return qElapsedCrossHour();
    return qFinishTime();
  }

  function BusLevelScreen(level) {
    return CatchTheBus(level);
  }

  function CatchTheBus(level) {
    const TOTAL = 8;
    const types = busJourneyTypes(level, TOTAL);
    let idx = 0;             // current question index (0..TOTAL-1)
    let solved = 0;         // questions completed
    let coinsThisGame = 0;
    let streak = 0;         // consecutive first-try correct
    let firstTry = true;
    let q = makeBusQuestion(types[idx]);
    let locked = false;
    let nextTimer = null, finishTimer = null, dead = false;

    const s = el("section", "screen bus");
    s.innerHTML = `
      <div class="topbar">
        <span></span>
        ${coinPill()}
      </div>
      <div class="clock-wrap">
        <div class="js-clock"></div>
        <div class="clock-digital js-digital">--:--</div>
      </div>
      <div class="question js-question"></div>
      <div class="answers js-answers"></div>
      <div class="hint js-hint hidden"></div>
      <div class="street">
        <div class="street__progress"><div class="street__progress-fill js-fill"></div></div>
        <div class="street__road-line"></div>
        <div class="street__stop">${busStopMarkup()}</div>
        <div class="street__bus js-bus">${busMarkup()}</div>
        <div class="street__sam js-streetsam">${samMarkup()}</div>
      </div>`;

    // put the home button into the topbar (left slot)
    s.querySelector(".topbar span").replaceWith(backBtn());

    const clockBox = s.querySelector(".js-clock");
    const digital = s.querySelector(".js-digital");
    const questionBox = s.querySelector(".js-question");
    const answersBox = s.querySelector(".js-answers");
    const hintBox = s.querySelector(".js-hint");
    const fill = s.querySelector(".js-fill");
    const streetSam = s.querySelector(".js-streetsam");
    const busEl = s.querySelector(".js-bus");

    function place() {
      const pct = solved / TOTAL;
      streetSam.style.left = (2 + pct * 66) + "%";
      fill.style.width = (pct * 100) + "%";
    }
    place();

    function render() {
      clockBox.innerHTML = clockMarkup(q.clock.h, q.clock.m, q.clock.showHands);
      if (q.showDigital) { digital.textContent = fmtTime(q.clock.h, q.clock.m); digital.style.visibility = "visible"; }
      else { digital.textContent = "??:??"; }
      questionBox.textContent = q.text;
      hintBox.classList.add("hidden");
      answersBox.innerHTML = "";
      q.options.forEach((opt) => {
        const b = el("button", "btn", opt + (q.unit || ""));
        b.type = "button";
        b.addEventListener("click", () => choose(b, opt));
        answersBox.appendChild(b);
      });
    }

    function choose(btn, opt) {
      if (locked) return;
      if (opt === q.answer) {
        locked = true;
        btn.classList.add("correct");
        Audio.play("correct");
        solved++;
        coinsThisGame++;
        addCoins(1);
        if (firstTry) {
          streak++;
          if (streak > 0 && streak % 5 === 0) { coinsThisGame += 5; addCoins(5, { bonus: true, label: "STREAK!" }); }
        } else {
          streak = 0;
        }
        place();
        nextTimer = setTimeout(next, 700);
      } else {
        btn.classList.add("wrong");
        btn.disabled = true;
        Audio.play("wrong");
        firstTry = false;
        streak = 0;
        hintBox.textContent = "💡 " + q.hint;
        hintBox.classList.remove("hidden");
        streetSam.classList.add("wobble");
        setTimeout(() => streetSam.classList.remove("wobble"), 500);
      }
    }

    function next() {
      if (dead) return;
      locked = false;
      if (solved >= TOTAL) { finish(); return; }
      idx++;
      firstTry = true;
      q = makeBusQuestion(types[idx]);
      render();
    }

    function finish() {
      if (dead) return;
      // bus pulls in, Sam hops on
      streetSam.style.left = "70%";
      busEl.classList.add("in");
      Audio.play("cheer");
      coinsThisGame += 10;
      addCoins(10, { bonus: true, label: "BUS!" });
      finishTimer = setTimeout(() => {
        show(() => BusEndScreen(level, coinsThisGame));
      }, 1400);
    }

    // stop pending timeouts if the player leaves mid-journey
    cleanup = () => { dead = true; clearTimeout(nextTimer); clearTimeout(finishTimer); };
    render();
    return s;
  }

  function busStopMarkup() {
    return `<svg viewBox="0 0 80 120" class="sam-svg"><rect x="34" y="20" width="8" height="96" fill="#5a6472" stroke="#1f2a44" stroke-width="3"/><rect x="10" y="8" width="60" height="26" rx="6" fill="#2bb3ff" stroke="#1f2a44" stroke-width="4"/><text x="40" y="26" font-size="13" font-weight="900" text-anchor="middle" fill="#fff">BUS</text></svg>`;
  }
  function busMarkup() {
    return `<svg viewBox="0 0 260 130" class="sam-svg"><rect x="6" y="14" width="248" height="80" rx="14" fill="#ff8a3d" stroke="#1f2a44" stroke-width="5"/><rect x="20" y="28" width="44" height="34" rx="6" fill="#bdecff" stroke="#1f2a44" stroke-width="4"/><rect x="76" y="28" width="44" height="34" rx="6" fill="#bdecff" stroke="#1f2a44" stroke-width="4"/><rect x="132" y="28" width="44" height="34" rx="6" fill="#bdecff" stroke="#1f2a44" stroke-width="4"/><rect x="190" y="24" width="52" height="44" rx="6" fill="#bdecff" stroke="#1f2a44" stroke-width="4"/><circle cx="70" cy="98" r="18" fill="#2f3645" stroke="#1f2a44" stroke-width="5"/><circle cx="190" cy="98" r="18" fill="#2f3645" stroke="#1f2a44" stroke-width="5"/><circle cx="70" cy="98" r="6" fill="#fff"/><circle cx="190" cy="98" r="6" fill="#fff"/></svg>`;
  }

  function BusEndScreen(level, coinsEarned) {
    const s = el("section", "screen end");
    s.innerHTML = `
      <h1 class="title end__title">🎉 You caught the bus!</h1>
      <div class="end__sam">${samMarkup()}</div>
      <div class="end__stats">
        <div>Coins earned this trip</div>
        <div class="big">+${coinsEarned} 🪙</div>
        <div>Total coins: <span class="js-coin-value">${state.coins}</span></div>
      </div>
      <div class="end__buttons">
        <button class="btn btn-play" data-go="again">▶ Play Again</button>
        <button class="btn btn-go" data-go="next">⏭ Next Level</button>
        <button class="btn btn-shop" data-go="shop">🛹 Shop</button>
        <button class="btn btn-ghost" data-go="home">🏠 Home</button>
      </div>`;
    s.querySelector('[data-go="again"]').addEventListener("click", () => { Audio.play("click"); show(() => CatchTheBus(level)); });
    s.querySelector('[data-go="next"]').addEventListener("click", () => { Audio.play("click"); show(() => CatchTheBus(Math.min(3, level + 1))); });
    s.querySelector('[data-go="shop"]').addEventListener("click", () => { Audio.play("click"); show(ShopScreen); });
    s.querySelector('[data-go="home"]').addEventListener("click", () => { Audio.play("click"); show(HomeScreen); });
    return s;
  }

  /* ======================================================================
     GAME 2 — NUMBER POP
     ====================================================================== */
  // Number Pop levels. ops: which operations appear. tier: 1-3 drives speed.
  const POP_LEVELS = [
    { group: "add", name: "Level 1 — add to 10",        max: 10,  ops: ["+"],      tier: 1, cls: "btn-go" },
    { group: "add", name: "Level 2 — add & take to 20", max: 20,  ops: ["+","-"], tier: 2, cls: "btn-pop" },
    { group: "add", name: "Level 3 — up to 100",        max: 100, ops: ["+","-"], tier: 3, cls: "btn-pop" },
    { group: "sub", name: "Take Away — to 10",          max: 10,  ops: ["-"],      tier: 1, cls: "btn-shop" },
    { group: "sub", name: "Take Away — to 20",          max: 20,  ops: ["-"],      tier: 2, cls: "btn-shop" },
    { group: "sub", name: "Take Away — to 100",         max: 100, ops: ["-"],      tier: 3, cls: "btn-shop" },
  ];

  function PopLevelScreen() {
    const s = el("section", "screen poplevels");
    s.innerHTML = `
      <div class="topbar"><span></span>${coinPill()}</div>
      <h1 class="title" style="color:#fff;font-size:calc(var(--u)*1.8)">🫧 Number Pop</h1>
      <div style="font-weight:800;text-align:center">Choose a level:</div>
      <div class="level-list js-levels"></div>`;
    s.querySelector(".topbar span").replaceWith(backBtn());
    const list = s.querySelector(".js-levels");
    let lastGroup = null;
    POP_LEVELS.forEach((lv) => {
      if (lv.group !== lastGroup) {
        list.appendChild(el("div", "level-group", lv.group === "sub" ? "➖ Taking away" : "➕➖ Adding &amp; taking away"));
        lastGroup = lv.group;
      }
      const b = el("button", "btn btn-big " + lv.cls, lv.name);
      b.type = "button";
      b.addEventListener("click", () => { Audio.play("click"); show(() => NumberPop(lv)); });
      list.appendChild(b);
    });
    return s;
  }

  // make a question for a level config → { text, sub, answer (number), kind }
  function makePopQuestion(lv) {
    const max = lv.max;
    const op = randChoice(lv.ops);
    if (op === "+") {
      if (Math.random() < 0.45) {
        // number bond: find the missing part to "make" the target
        const target = randInt(max <= 10 ? 4 : 8, max);
        const part = randInt(1, target - 1);
        return { text: `Make ${target}`, sub: `${part} + ▢`, answer: target - part, kind: "make" };
      }
      const ans = randInt(max <= 10 ? 2 : 5, max);
      const a = randInt(1, ans - 1), b = ans - a;
      return { text: `${a} + ${b} = ?`, sub: "Pop the answer!", answer: ans, kind: "sum" };
    }
    // subtraction
    if (lv.tier >= 2 && Math.random() < 0.3) {
      // missing number: a - ▢ = result  → answer is what was taken away
      const a = randInt(6, max);
      const result = randInt(0, a - 2);
      return { text: `${a} - ▢ = ${result}`, sub: "Pop the missing number!", answer: a - result, kind: "submiss" };
    }
    const a = randInt(2, max), b = randInt(1, a - 1);
    return { text: `${a} - ${b} = ?`, sub: "Pop the answer!", answer: a - b, kind: "sum" };
  }

  function NumberPop(lv) {
    const DURATION = 180; // seconds
    let timeLeft = DURATION;
    let score = 0, streak = 0, best = 0, coinsThisGame = 0;
    let q = makePopQuestion(lv);
    let bubbles = [];
    let running = true;
    let lastT = null;
    let spawnAcc = 0;
    let rafId = null, timerId = null;

    const maxNum = lv.max;

    const s = el("section", "screen pop");
    s.innerHTML = `
      <div class="pop__hud">
        ${backBtn().outerHTML}
        <span class="hud-chip">⭐ <span class="js-score">0</span></span>
        <span class="hud-chip">🔥 <span class="js-streak">0</span></span>
        <span class="hud-chip timer js-timer">⏱ 3:00</span>
        ${coinPill()}
      </div>
      <div class="pop__target js-target"></div>
      <div class="pop__field js-field">
        <div class="pop__sam js-popsam">${samMarkup()}</div>
      </div>`;

    // wire the freshly-built back button (outerHTML above lost its listener)
    s.querySelector(".btn-back").addEventListener("click", () => { Audio.play("click"); stop(); show(HomeScreen); });

    const targetBox = s.querySelector(".js-target");
    const field = s.querySelector(".js-field");
    const popSam = s.querySelector(".js-popsam");
    const scoreEl = s.querySelector(".js-score");
    const streakEl = s.querySelector(".js-streak");
    const timerEl = s.querySelector(".js-timer");

    function setTarget() {
      targetBox.innerHTML = `${q.text}${q.sub ? `<small>${q.sub}</small>` : ""}`;
    }
    setTarget();

    function fieldSize() {
      return { w: field.clientWidth, h: field.clientHeight };
    }
    function bubbleSize() {
      const { w } = fieldSize();
      return clamp(Math.round(w / 7), 50, 84);
    }

    function spawnBubble(forceValue, startY) {
      const { w, h } = fieldSize();
      const size = bubbleSize();
      let value;
      if (forceValue != null) value = forceValue;
      else if (Math.random() < 0.38) value = q.answer;
      else {
        // plausible distractor near the answer / within range
        if (Math.random() < 0.5) value = clamp(q.answer + randChoice([-3,-2,-1,1,2,3,5,-5]), 0, maxNum);
        else value = randInt(0, maxNum);
      }
      const b = document.createElement("button");
      b.type = "button";
      b.className = "bubble";
      b.style.setProperty("--bsize", size + "px");
      const hue = randInt(0, 360);
      b.style.background = `hsl(${hue} 90% 72%)`;
      b.textContent = value;
      const x = clamp(randInt(0, w - size), 0, Math.max(0, w - size));
      // start just inside the bottom (visible right away) unless a height is given
      const y0 = (startY != null) ? startY : (h - size - randInt(0, Math.round(size * 0.8)));
      const obj = { el: b, x, y: y0, vy: 32 + Math.random() * 18 + lv.tier * 4, value, dead: false };
      b.style.transform = `translate(${x}px, ${obj.y}px)`;
      b.addEventListener("pointerdown", (ev) => { ev.preventDefault(); tap(obj); }, { passive: false });
      field.appendChild(b);
      bubbles.push(obj);
      return obj;
    }

    function hasAnswerOnScreen() {
      return bubbles.some((b) => !b.dead && b.value === q.answer);
    }

    function tap(obj) {
      if (!running || obj.dead) return;
      if (obj.value === q.answer) {
        obj.dead = true;
        obj.el.classList.add("pop");
        Audio.play("pop");
        setTimeout(() => obj.el.remove(), 280);
        score++;
        streak++;
        if (streak > best) best = streak;
        coinsThisGame++;
        addCoins(1);
        if (streak % 5 === 0) { coinsThisGame += 5; addCoins(5, { bonus: true, label: "STREAK!" }); }
        scoreEl.textContent = score;
        streakEl.textContent = streak;
        popSam.classList.remove("trick"); void popSam.offsetWidth; popSam.classList.add("trick");
        // new question — drop the answer into view straight away
        q = makePopQuestion(lv);
        setTarget();
        if (!hasAnswerOnScreen()) {
          const bs = bubbleSize();
          spawnBubble(q.answer, randInt(bs, Math.max(bs + 1, Math.round(fieldSize().h * 0.6))));
        }
      } else {
        obj.dead = true;
        obj.el.classList.add("fizz");
        Audio.play("fizz");
        setTimeout(() => obj.el.remove(), 300);
        streak = 0;
        streakEl.textContent = streak;
      }
    }

    function frame(t) {
      if (!running) return;
      if (lastT == null) lastT = t;
      const dt = Math.min(0.05, (t - lastT) / 1000);
      lastT = t;
      const { h } = fieldSize();
      const size = bubbleSize();

      // move bubbles up
      for (const b of bubbles) {
        if (b.dead) continue;
        b.y -= b.vy * dt;
        b.el.style.transform = `translate(${b.x}px, ${b.y}px)`;
        if (b.y < -size) {
          b.dead = true;
          b.el.remove();
        }
      }
      bubbles = bubbles.filter((b) => !b.dead);

      // always keep a correct answer on-screen and visible
      if (!hasAnswerOnScreen()) {
        spawnBubble(q.answer, randInt(size, Math.max(size + 1, Math.round(h * 0.6))));
      }
      // keep the field busy with plenty of options
      spawnAcc += dt;
      const interval = clamp(0.7 - lv.tier * 0.1, 0.38, 0.7);
      if (spawnAcc >= interval && bubbles.length < 10) {
        spawnAcc = 0;
        spawnBubble();
      }
      rafId = requestAnimationFrame(frame);
    }

    function tick() {
      timeLeft--;
      const mm = Math.floor(timeLeft / 60), ss = timeLeft % 60;
      timerEl.textContent = "⏱ " + mm + ":" + pad2(ss);
      if (timeLeft <= 15) timerEl.classList.add("low");
      if (timeLeft <= 0) finish();
    }

    function finish() {
      stop();
      Audio.play("cheer");
      coinsThisGame += 10;
      addCoins(10, { bonus: true, label: "FINISH!" });
      if (best > state.bestStreak) state.bestStreak = best;
      if (score > state.bestScore) state.bestScore = score;
      saveState();
      show(() => PopEndScreen(lv, score, best, coinsThisGame));
    }

    function stop() {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (timerId) clearInterval(timerId);
    }

    // start once the field has a real size — seed several bubbles immediately
    requestAnimationFrame(() => {
      const fh = fieldSize().h, bs = bubbleSize();
      spawnBubble(q.answer, randInt(bs, Math.max(bs + 1, Math.round(fh * 0.55))));
      for (let k = 0; k < 4; k++) spawnBubble(null, randInt(bs, Math.max(bs + 1, fh - bs)));
      rafId = requestAnimationFrame(frame);
      timerId = setInterval(tick, 1000);
    });

    cleanup = stop; // ensure timers stop if user navigates away
    return s;
  }

  function PopEndScreen(lv, score, best, coinsEarned) {
    const s = el("section", "screen end");
    s.innerHTML = `
      <h1 class="title end__title">⏰ Time's up!</h1>
      <div class="end__sam">${samMarkup()}</div>
      <div class="end__stats">
        <div>Score: <span class="big">${score}</span></div>
        <div>Best streak: 🔥 ${best}</div>
        <div>Coins earned: +${coinsEarned} 🪙</div>
        <div>Total coins: <span class="js-coin-value">${state.coins}</span></div>
      </div>
      <div class="end__buttons">
        <button class="btn btn-play" data-go="again">▶ Play Again</button>
        <button class="btn btn-shop" data-go="shop">🛹 Shop</button>
        <button class="btn btn-ghost" data-go="home">🏠 Home</button>
      </div>`;
    s.querySelector('[data-go="again"]').addEventListener("click", () => { Audio.play("click"); show(() => NumberPop(lv)); });
    s.querySelector('[data-go="shop"]').addEventListener("click", () => { Audio.play("click"); show(ShopScreen); });
    s.querySelector('[data-go="home"]').addEventListener("click", () => { Audio.play("click"); show(HomeScreen); });
    return s;
  }

  /* ======================================================================
     SAM'S SKATE SHOP
     ====================================================================== */
  // Defaults are free + pre-owned so the child can always revert a look.
  const SHOP_ITEMS = [
    // free defaults (always owned, tap to revert a look)
    { id: "deck-classic",   slot: "deck",   name: "Blue Deck",     price: 0 },
    { id: "wheels-standard",slot: "wheels", name: "Black Wheels",  price: 0 },
    { id: "top-tee",        slot: "top",    name: "Striped Tee",   price: 0 },
    { id: "helmet-none",    slot: "helmet", name: "No Helmet",     price: 0 },
    { id: "extra-none",     slot: "extra",  name: "Nothing",       price: 0 },
    // cheap first, pricier to save up for
    { id: "deck-red",       slot: "deck",   name: "Red Deck",      price: 10 },
    { id: "deck-green",     slot: "deck",   name: "Green Deck",    price: 10 },
    { id: "wheels-blue",    slot: "wheels", name: "Blue Wheels",   price: 10 },
    { id: "wheels-green",   slot: "wheels", name: "Green Wheels",  price: 10 },
    { id: "deck-pink",      slot: "deck",   name: "Pink Deck",     price: 12 },
    { id: "deck-stars",     slot: "deck",   name: "Stars Deck",    price: 15 },
    { id: "wheels-pink",    slot: "wheels", name: "Pink Wheels",   price: 15 },
    { id: "helmet-red",     slot: "helmet", name: "Red Helmet",    price: 15 },
    { id: "helmet-blue",    slot: "helmet", name: "Blue Helmet",   price: 15 },
    { id: "top-hoodie",     slot: "top",    name: "Cool Hoodie",   price: 15 },
    { id: "extra-bowtie",   slot: "extra",  name: "Bow Tie",       price: 15 },
    { id: "deck-flames",    slot: "deck",   name: "Flames Deck",   price: 20 },
    { id: "helmet-green",   slot: "helmet", name: "Green Helmet",  price: 20 },
    { id: "top-stars",      slot: "top",    name: "Stars Shirt",   price: 20 },
    { id: "deck-rainbow",   slot: "deck",   name: "Rainbow Deck",  price: 25 },
    { id: "wheels-glow",    slot: "wheels", name: "Glow Wheels",   price: 25 },
    { id: "helmet-gold",    slot: "helmet", name: "Gold Helmet",   price: 25 },
    { id: "top-hero",       slot: "top",    name: "Hero Shirt",    price: 25 },
    { id: "extra-sunglasses",slot:"extra",  name: "Sunglasses",    price: 25 },
    { id: "deck-galaxy",    slot: "deck",   name: "Galaxy Deck",   price: 30 },
    { id: "wheels-fire",    slot: "wheels", name: "Fire Wheels",   price: 30 },
    { id: "deck-checker",   slot: "deck",   name: "Checker Deck",  price: 35 },
    { id: "top-rainbow",    slot: "top",    name: "Rainbow Shirt", price: 35 },
    { id: "extra-cape",     slot: "extra",  name: "Super Cape",    price: 50 },
  ];

  function swatchMarkup(item) {
    const ink = "#1f2a44";
    if (item.slot === "deck") {
      const d = DECKS[item.id];
      let fill = "#3a7bd5", defs = "", overlay = "";
      if (d.kind === "rainbow") {
        const gid = uid();
        defs = `<linearGradient id="s-${gid}" x1="0" x2="1"><stop offset="0" stop-color="#ff5a5a"/><stop offset=".4" stop-color="#ffd23f"/><stop offset=".7" stop-color="#36c46a"/><stop offset="1" stop-color="#9b6cff"/></linearGradient>`;
        fill = `url(#s-${gid})`;
      } else { fill = d.fill; }
      if (d.kind === "stars") overlay = [22,46,70].map(x=>`<circle cx="${x}" cy="22" r="3" fill="#fff"/>`).join("");
      if (d.kind === "flames") overlay = [22,46,70].map(x=>`<path d="M${x} 28 q3 -8 0 -11 q5 3 4 11 z" fill="#ff5a5a"/>`).join("");
      if (d.kind === "checker") overlay = [0,1,2,3,4,5].map(i=>`<rect x="${8+i*13}" y="${i%2===0?14:21}" width="13" height="7" fill="#1f2a44"/>`).join("");
      return `<svg viewBox="0 0 92 44" width="100%"><defs>${defs}</defs><rect x="6" y="14" width="80" height="14" rx="7" fill="${fill}" stroke="${ink}" stroke-width="3"/>${overlay}<circle cx="22" cy="34" r="5" fill="#2f3645" stroke="${ink}" stroke-width="2"/><circle cx="70" cy="34" r="5" fill="#2f3645" stroke="${ink}" stroke-width="2"/></svg>`;
    }
    if (item.slot === "wheels") {
      const w = WHEELS[item.id];
      return `<svg viewBox="0 0 92 44" width="100%"><circle cx="32" cy="22" r="13" fill="${w.fill}" stroke="${ink}" stroke-width="3"/><circle cx="60" cy="22" r="13" fill="${w.fill}" stroke="${ink}" stroke-width="3"/><circle cx="32" cy="22" r="4" fill="#fff"/><circle cx="60" cy="22" r="4" fill="#fff"/></svg>`;
    }
    if (item.slot === "helmet") {
      if (item.id === "helmet-none") return `<svg viewBox="0 0 92 44" width="100%"><circle cx="46" cy="26" r="14" fill="#ffd9b3" stroke="${ink}" stroke-width="3"/><path d="M34 22 Q46 8 58 22" fill="#e3c05a" stroke="${ink}" stroke-width="3"/></svg>`;
      const c = HELMETS[item.id];
      return `<svg viewBox="0 0 92 44" width="100%"><path d="M28 30 Q28 8 46 8 Q64 8 64 30 Z" fill="${c}" stroke="${ink}" stroke-width="3"/><path d="M28 30 Q46 22 64 30" fill="none" stroke="${ink}" stroke-width="3"/></svg>`;
    }
    if (item.slot === "top") {
      const t = TOPS[item.id];
      if (t.kind === "tee") return `<svg viewBox="0 0 92 44" width="100%"><path d="M30 10 L62 10 L66 34 L26 34 Z" fill="${t.a}" stroke="${ink}" stroke-width="3"/><rect x="27" y="18" width="38" height="5" fill="${t.b}"/><rect x="27" y="26" width="38" height="5" fill="${t.b}"/></svg>`;
      if (t.kind === "hoodie") return `<svg viewBox="0 0 92 44" width="100%"><path d="M30 10 L62 10 L66 34 L26 34 Z" fill="${t.fill}" stroke="${ink}" stroke-width="3"/><path d="M38 10 Q46 18 54 10" fill="#2aa358" stroke="${ink}" stroke-width="2"/></svg>`;
      if (t.kind === "hero") return `<svg viewBox="0 0 92 44" width="100%"><path d="M30 10 L62 10 L66 34 L26 34 Z" fill="${t.fill}" stroke="${ink}" stroke-width="3"/><path d="M46 16 l2 5 6 0 -5 4 2 6 -5 -3 -5 3 2 -6 -5 -4 6 0 z" fill="${t.emblem}" stroke="${ink}" stroke-width="1"/></svg>`;
      if (t.kind === "stars") return `<svg viewBox="0 0 92 44" width="100%"><path d="M30 10 L62 10 L66 34 L26 34 Z" fill="${t.fill}" stroke="${ink}" stroke-width="3"/><circle cx="40" cy="20" r="2.5" fill="#fff"/><circle cx="52" cy="26" r="2.5" fill="#fff"/><circle cx="46" cy="16" r="2.5" fill="#fff"/></svg>`;
      const gid = "ts-" + uid();
      return `<svg viewBox="0 0 92 44" width="100%"><defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ff5a5a"/><stop offset=".4" stop-color="#ffd23f"/><stop offset=".7" stop-color="#36c46a"/><stop offset="1" stop-color="#9b6cff"/></linearGradient></defs><path d="M30 10 L62 10 L66 34 L26 34 Z" fill="url(#${gid})" stroke="${ink}" stroke-width="3"/></svg>`;
    }
    // extras
    if (item.id === "extra-none") return `<div style="font-size:1.6em">🚫</div>`;
    if (item.id === "extra-sunglasses") return `<div style="font-size:2em">🕶️</div>`;
    if (item.id === "extra-bowtie") return `<div style="font-size:2em">🎀</div>`;
    if (item.id === "extra-cape") return `<div style="font-size:2em">🦸</div>`;
    return "";
  }

  function ShopScreen() {
    const s = el("section", "screen shop");
    s.innerHTML = `
      <div class="topbar">${backBtn().outerHTML}<h2 class="title" style="font-size:calc(var(--u)*1.5)">🛹 Skate Shop</h2>${coinPill()}</div>
      <div class="shop__body">
        <div class="shop__preview">
          <div class="sam-box js-preview">${samMarkup()}</div>
          <div style="font-weight:800;text-align:center">Tap an item to wear it!</div>
        </div>
        <div class="shop__items js-items"></div>
      </div>`;
    s.querySelector(".btn-back").addEventListener("click", () => { Audio.play("click"); show(HomeScreen); });

    const preview = s.querySelector(".js-preview");
    const itemsBox = s.querySelector(".js-items");

    function redrawPreview() { preview.innerHTML = samMarkup(); }

    function renderItems() {
      itemsBox.innerHTML = "";
      SHOP_ITEMS.forEach((item) => {
        const owned = state.owned.includes(item.id);
        const equipped = state.equipped[item.slot] === item.id;
        const node = el("div", "item");
        let btnHtml;
        if (equipped) btnHtml = `<button class="item__btn equipped">Wearing ✓</button>`;
        else if (owned) btnHtml = `<button class="item__btn equip">Wear</button>`;
        else {
          const canAfford = state.coins >= item.price;
          btnHtml = `<button class="item__btn locked ${canAfford ? "" : "cant"}">🪙 ${item.price}</button>`;
        }
        node.innerHTML = `
          <div class="item__swatch">${swatchMarkup(item)}</div>
          <div class="item__name">${item.name}</div>
          ${btnHtml}`;
        node.querySelector(".item__btn").addEventListener("click", () => handle(item, node));
        itemsBox.appendChild(node);
      });
    }

    function handle(item, node) {
      const owned = state.owned.includes(item.id);
      if (owned) {
        state.equipped[item.slot] = item.id;
        saveState();
        Audio.play("click");
        redrawPreview();
        renderItems();
      } else if (state.coins >= item.price) {
        state.coins -= item.price;
        state.owned.push(item.id);
        state.equipped[item.slot] = item.id;
        saveState();
        Audio.play("coin");
        refreshCoinDisplays();
        redrawPreview();
        renderItems();
      } else {
        // can't afford — gentle nudge, shown right on the item the child tapped
        Audio.play("fizz");
        const need = item.price - state.coins;
        node.classList.add("shake");
        setTimeout(() => node.classList.remove("shake"), 400);
        spawnCoinFx("Need " + need + " more", node.querySelector(".item__btn"));
      }
    }

    renderItems();
    return s;
  }

  /* ======================================================================
     Service worker registration (relative path → GitHub Pages friendly)
     ====================================================================== */
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  /* ======================================================================
     Boot
     ====================================================================== */
  show(HomeScreen);
})();
