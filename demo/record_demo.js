#!/usr/bin/env node
/*
 * Enregistreur de la vidéo de démonstration Procura Santé.
 *
 * Lit demo/scenes.json (généré par demo/tools/build_scenes.py), pilote
 * l'application lancée sur le port 3001 avec Playwright et filme le tout en
 * 1920 x 1080 (recordVideo). Chaque scène dure exactement sa durée cible : les
 * actions sont jouées à un rythme humain (curseur visible, défilement doux,
 * saisie lettre par lettre, cadres de mise en évidence), puis l'image est
 * tenue jusqu'à la fin de la scène. Une action dont le libellé a disparu est
 * passée et notée dans le journal, sans arrêter l'enregistrement.
 *
 * Usage :
 *   node demo/record_demo.js                    # toute la vidéo
 *   node demo/record_demo.js --only 06,07       # quelques scènes (essai)
 *   node demo/record_demo.js --no-video         # répétition sans fichier vidéo
 *   node demo/record_demo.js --engine recordvideo
 *
 * Deux moteurs de capture :
 *   screencast (défaut)  fenêtre 1440 x 810 rendue en x4/3 : chaque image est
 *                        capturée en 1920 x 1080 pixels réels (texte net), avec
 *                        son horodatage ; assemble.sh en fait une vidéo à 30 i/s.
 *   recordvideo          recordVideo de Playwright, fenêtre 1920 x 1080 (interface
 *                        plus petite à l'écran, VP8 plus compressé) -> demo_raw.webm.
 *
 * Variables d'environnement :
 *   DEMO_BASE_URL  URL de l'application   (défaut : base_url de scenes.json)
 *   DEMO_OUT       dossier de sortie      (défaut : demo/out)
 *   DEMO_IDS       JSON produit par tools/demo_ids.py (sinon le script le lance
 *                  avec DEMO_PYTHON, défaut ../venv-sante/bin/python ou python3)
 *   DEMO_CONTACT_EMAIL, DEMO_CONTACT_PHONE, DEMO_CONTACT_WEB
 *                  coordonnées du carton de conclusion (scène 18). Si aucune n'est
 *                  définie, celles de scenes.json sont utilisées ; vides par défaut :
 *                  le carton n'affiche alors que l'appel « Demandez votre démonstration ».
 *   DEMO_NO_WARMUP=1  ne pas préparer les écrans avant le tournage
 *
 * Sorties (dans DEMO_OUT) : frames/ + frames.json (screencast) ou demo_raw.webm
 * (recordvideo), timeline.json, record.log
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { chromium } = require('playwright');

const DEMO = __dirname;
const ROOT = path.resolve(DEMO, '..');
const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const ONLY = argVal('--only') ? argVal('--only').split(',').map((s) => s.padStart(2, '0')) : null;
const NO_VIDEO = args.includes('--no-video');
const ENGINE = argVal('--engine') || process.env.DEMO_ENGINE || 'screencast';

const SPEC = JSON.parse(fs.readFileSync(path.join(DEMO, 'scenes.json'), 'utf8'));
const BASE = (process.env.DEMO_BASE_URL || SPEC.base_url).replace(/\/$/, '');
const OUT = path.resolve(process.env.DEMO_OUT || path.join(DEMO, 'out'));
fs.mkdirSync(OUT, { recursive: true });

// Fenêtre 1440 x 810 (16:9) rendue avec un facteur 4/3 : l'image fait 1920 x 1080
// pixels réels, nette, et l'interface garde sa mise en page « bureau » habituelle.
const VIDEO = SPEC.video_size || { width: 1920, height: 1080 };
const VIEW = ENGINE === 'recordvideo' ? { ...VIDEO } : (SPEC.viewport || { width: 1440, height: 810 });
const DSF = ENGINE === 'recordvideo' ? 1 : (SPEC.device_scale_factor || VIDEO.width / VIEW.width);

const logLines = [];
function log(...m) {
  const line = `[${new Date().toISOString().slice(11, 23)}] ${m.join(' ')}`;
  logLines.push(line);
  console.log(line);
}

// ---------------------------------------------------------------- identifiants
function loadIds() {
  if (process.env.DEMO_IDS && fs.existsSync(process.env.DEMO_IDS)) {
    return JSON.parse(fs.readFileSync(process.env.DEMO_IDS, 'utf8'));
  }
  const candidates = [process.env.DEMO_PYTHON, path.resolve(ROOT, '../venv-sante/bin/python'), 'python3'].filter(Boolean);
  for (const py of candidates) {
    if (py.includes('/') && !fs.existsSync(py)) continue;
    const r = spawnSync(py, [path.join(DEMO, 'tools', 'demo_ids.py')], { cwd: ROOT, encoding: 'utf8' });
    if (r.status === 0) {
      try { return JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))); } catch (e) { /* essai suivant */ }
    }
  }
  log('ATTENTION : identifiants de démo introuvables, les fiches seront ouvertes depuis les listes.');
  return {};
}
const IDS = loadIds();

// {ids.lab} -> identifiant, {label.lab} -> libellé visible (n° de demande, nom du patient...)
function tpl(s) {
  if (typeof s !== 'string') return s;
  return s.replace(/\{(ids|label)\.(\w+)\}/g, (m, kind, key) => {
    const e = IDS[key];
    if (!e) return m;
    return kind === 'ids' ? e.id : e.label;
  });
}
const unresolved = (s) => typeof s === 'string' && /\{(ids|label)\./.test(s);

// ---------------------------------------------------------------- PRNG déterministe
let seed = 20261214;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

// ---------------------------------------------------------------- calque injecté
// Curseur, onde de clic, cadre de mise en évidence, bandeau de titre de scène,
// cartons plein écran et maquette de téléphone. Injecté dans chaque document
// (survit aux rechargements), uniquement dans le cadre principal.
function overlayInit() {
  if (window.top !== window || window.__demo) return;
  // Voile : image figée de l'écran précédent, posée pendant un chargement (navigation,
  // connexion) puis retirée en fondu quand la page est prête. Conservé dans
  // sessionStorage pour survivre au rechargement complet qui suit la connexion.
  const VEIL_KEY = 'demoVeil';
  function veilEl(url) {
    let v = document.getElementById('demo-veil');
    if (!v) {
      v = document.createElement('img'); v.id = 'demo-veil';
      v.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483590;pointer-events:none;opacity:1;transition:opacity .35s ease';
      document.documentElement.appendChild(v);
    }
    v.style.opacity = '1';
    v.src = url;
    return v;
  }
  // Au tout début du document, <html> n'existe pas encore : on attend sa création
  // (observateur synchrone, avant le premier affichage).
  function whenRoot(cb) {
    if (document.documentElement) return cb();
    const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); cb(); } });
    mo.observe(document, { childList: true });
  }
  try { const u = sessionStorage.getItem(VEIL_KEY); if (u) whenRoot(() => veilEl(u)); } catch (e) { /* stockage indisponible */ }
  const BLUE = '#2563eb', NAVY = '#063472', PALE = '#d2e8fe', TEXT = '#0f172a', MUTED = '#64748b', BORDER = '#e2e8f0';
  const FONT = "Inter, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const css = `
    #demo-layer{position:fixed;inset:0;pointer-events:none;z-index:2147483600;font-family:${FONT}}
    #demo-cursor{position:fixed;left:0;top:0;pointer-events:none;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;
      background:rgba(15,23,42,.78);border:2px solid #fff;box-sizing:border-box;z-index:2147483646;
      transition-property:transform;transition-timing-function:cubic-bezier(.45,.05,.25,1);will-change:transform}
    #demo-cursor.press{background:${BLUE}}
    .demo-ripple{position:fixed;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:2px solid ${BLUE};
      z-index:2147483645;animation:demoRipple .6s ease-out forwards}
    @keyframes demoRipple{from{transform:scale(.6);opacity:.95}to{transform:scale(3.2);opacity:0}}
    .demo-hl{position:fixed;border:2px solid ${BLUE};border-radius:6px;background:rgba(37,99,235,.05);
      z-index:2147483640;opacity:0;transition:opacity .25s ease}
    .demo-hl.on{opacity:1}
    #demo-lt{position:fixed;left:24px;bottom:24px;display:flex;align-items:center;gap:14px;background:#fff;
      border:1px solid ${BORDER};border-radius:6px;padding:12px 18px 12px 12px;box-shadow:0 4px 14px rgba(15,23,42,.08);
      z-index:2147483642;opacity:0;transform:translateY(12px);transition:opacity .45s ease,transform .45s ease;max-width:640px}
    #demo-lt.on{opacity:1;transform:none}
    #demo-lt .ic{width:44px;height:44px;border-radius:6px;background:${PALE};border:1px solid #bcdcfd;display:flex;
      align-items:center;justify-content:center;flex:none}
    #demo-lt .ic img{width:30px;height:30px;object-fit:contain}
    #demo-lt .k{font-size:12px;font-weight:600;color:${BLUE};letter-spacing:.02em;margin-bottom:2px}
    #demo-lt .t{font-size:17px;font-weight:600;color:${TEXT};line-height:1.25}
    #demo-lt .s{font-size:13px;color:${MUTED};margin-top:2px}
    #demo-card{position:fixed;inset:0;z-index:2147483643;display:flex;align-items:center;justify-content:center;
      opacity:0;transition:opacity .6s ease;background:#f8fafc;color:${TEXT}}
    #demo-card.on{opacity:1}
    #demo-card.navy{background:${NAVY};color:#fff}
    #demo-card .wrap{display:flex;align-items:center;gap:64px;max-width:1120px;padding:0 48px}
    #demo-card .mascot{height:360px;flex:none}
    #demo-card .brand{display:flex;align-items:center;gap:14px;margin-bottom:22px}
    #demo-card .brand .av{width:52px;height:52px;border-radius:6px;background:${PALE};border:1px solid #bcdcfd;display:flex;
      align-items:center;justify-content:center;overflow:hidden}
    #demo-card .brand .av img{width:46px;height:46px;object-fit:contain}
    #demo-card .brand .nm{font-size:34px;font-weight:700;letter-spacing:-.01em}
    #demo-card .brand .nm b{color:${BLUE};font-weight:700}
    #demo-card.navy .brand .nm b{color:#93c5fd}
    #demo-card h1{font-size:44px;line-height:1.15;font-weight:700;margin:0 0 14px;letter-spacing:-.015em}
    #demo-card p.sub{font-size:20px;line-height:1.5;color:${MUTED};margin:0 0 26px;max-width:620px}
    #demo-card.navy p.sub{color:#cbd5e1}
    #demo-card .icons{display:flex;gap:10px;flex-wrap:wrap;max-width:640px}
    #demo-card .icons span{width:46px;height:46px;border-radius:6px;background:${PALE};border:1px solid #bcdcfd;display:flex;
      align-items:center;justify-content:center}
    #demo-card .icons img{width:32px;height:32px;object-fit:contain}
    #demo-card .lines{display:flex;flex-direction:column;gap:18px;margin-top:10px}
    #demo-card .line{display:flex;align-items:center;gap:18px;font-size:24px;opacity:0;transform:translateY(8px);
      transition:opacity .5s ease,transform .5s ease}
    #demo-card .line.on{opacity:1;transform:none}
    #demo-card .line span{width:54px;height:54px;border-radius:6px;background:${PALE};border:1px solid #bcdcfd;display:flex;
      align-items:center;justify-content:center;flex:none}
    #demo-card .line img{width:38px;height:38px;object-fit:contain}
    #demo-card .contact{display:flex;flex-direction:column;gap:10px;font-size:18px;margin-top:4px;color:#e2e8f0}
    #demo-card .contact div{border:1px solid rgba(255,255,255,.22);border-radius:6px;padding:9px 16px;white-space:nowrap;width:max-content}
    #demo-card .foot{position:absolute;bottom:26px;left:0;right:0;text-align:center;font-size:13px;color:${MUTED}}
    #demo-card.navy .foot{color:#94a3b8}
    #demo-black{position:fixed;inset:0;background:#000;z-index:2147483647}
    #demo-phone-stage{position:fixed;inset:0;z-index:2147483641;background:#f8fafc;display:flex;align-items:center;
      justify-content:center;gap:80px;opacity:0;transition:opacity .5s ease}
    #demo-phone-stage.on{opacity:1}
    #demo-phone-stage .txt{max-width:440px}
    #demo-phone-stage .txt h2{font-size:30px;font-weight:700;margin:0 0 18px;color:${TEXT};letter-spacing:-.01em}
    #demo-phone-stage .txt .row{display:flex;align-items:center;gap:14px;font-size:18px;color:${TEXT};margin:12px 0}
    #demo-phone-stage .txt .row span{width:40px;height:40px;border-radius:6px;background:${PALE};border:1px solid #bcdcfd;
      display:flex;align-items:center;justify-content:center;flex:none}
    #demo-phone-stage .txt .row img{width:28px;height:28px;object-fit:contain}
    #demo-phone-stage.pre{opacity:0 !important;visibility:hidden}
    #demo-phone{position:relative;width:390px;height:844px;border:12px solid #0f172a;border-radius:44px;overflow:hidden;background:#fff;
      transform:scale(.84);transform-origin:center;box-shadow:0 10px 30px rgba(15,23,42,.18);flex:none}
    #demo-phone iframe{position:absolute;left:0;top:0;width:390px;height:844px;border:0;display:block;opacity:0;transition:opacity .35s ease}
    #demo-phone iframe.ready{opacity:1}
  `;
  const st = document.createElement('style'); st.textContent = css;
  const layer = document.createElement('div'); layer.id = 'demo-layer';
  const cursor = document.createElement('div'); cursor.id = 'demo-cursor'; cursor.style.opacity = '0';
  let cx = 720, cy = 450;
  cursor.style.transform = 'translate(' + cx + 'px,' + cy + 'px)';
  function mount() {
    if (!document.body) return setTimeout(mount, 30);
    document.head.appendChild(st); document.body.appendChild(layer); document.body.appendChild(cursor);
  }
  mount();
  const hls = new Map();
  let ctr = 0;
  const visible = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  };
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  function roots(scope) {
    const overlays = [...document.querySelectorAll('[role=dialog], [role=presentation] .MuiPaper-root, .MuiPopover-paper, .MuiMenu-paper, [role=listbox]')]
      .filter(visible);
    const main = document.querySelector('main') || document.querySelector('[role=main]');
    const nav = document.querySelector('.MuiDrawer-paper, nav');
    if (scope === 'nav') return [nav || document.body];
    if (scope === 'any') return [...overlays, document.body];
    if (scope === 'dialog') return overlays.length ? overlays : [document.body];
    return [...overlays, main || document.body];
  }
  window.__demo = {
    find(text, opts) {
      opts = opts || {};
      const want = norm(text);
      const wl = want.toLowerCase();
      for (const root of roots(opts.scope)) {
        const cands = [];
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = tw.nextNode())) {
          const v = norm(n.nodeValue);
          if (!v) continue;
          const vl = v.toLowerCase();
          if (!vl.includes(wl) && !(wl.includes(vl) && vl.length > 2)) continue;
          let el = n.parentElement;
          if (!el || el.closest('#demo-layer')) continue;
          // remonter tant que le parent porte exactement le même texte (libellé coupé en plusieurs noeuds)
          let full = norm(el.innerText || el.textContent);
          let guard = 0;
          while (full.toLowerCase() !== wl && full.length < want.length && el.parentElement && guard++ < 4) {
            el = el.parentElement; full = norm(el.innerText || el.textContent);
          }
          const fl = full.toLowerCase();
          let score;
          if (full === want) score = 0;
          else if (fl === wl) score = 1;
          else if (fl.startsWith(wl)) score = 2;
          else if (fl.includes(wl)) score = 3 + Math.min(full.length / 200, 1);
          else continue;
          if (opts.exact && score > 1) continue;
          if (!visible(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.right < 0 || r.left > innerWidth) continue;
          cands.push({ el, score, r });
        }
        if (!cands.length) continue;
        cands.sort((a, b) => a.score - b.score || (a.r.top + scrollY) - (b.r.top + scrollY));
        let el = cands[Math.min(opts.nth || 0, cands.length - 1)].el;
        if (opts.closest) { const c = el.closest(opts.closest); if (c && visible(c)) el = c; }
        const id = String(++ctr);
        el.setAttribute('data-demo-t', id);
        return id;
      }
      return null;
    },
    mark(selector, opts) {
      opts = opts || {};
      const list = [...document.querySelectorAll(selector)].filter((e) => visible(e) && !e.closest('#demo-layer'));
      const n = opts.nth || 0;
      let el = n < 0 ? list[list.length + n] : list[n];
      if (!el) return null;
      if (opts.closest) { const c = el.closest(opts.closest); if (c && visible(c)) el = c; }
      const id = String(++ctr);
      el.setAttribute('data-demo-t', id);
      return id;
    },
    veil(url) {
      let kept = true;
      try { sessionStorage.setItem(VEIL_KEY, url); } catch (e) { kept = false; }
      veilEl(url);
      return kept;
    },
    veilOff() {
      try { sessionStorage.removeItem(VEIL_KEY); } catch (e) { /* rien */ }
      const v = document.getElementById('demo-veil');
      if (v) { v.style.opacity = '0'; setTimeout(() => v.remove(), 400); }
    },
    cursorShow(on) { cursor.style.opacity = on ? '1' : '0'; },
    cursorTo(x, y, ms) {
      cursor.style.transitionDuration = ms + 'ms';
      cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      cx = x; cy = y;
    },
    cursorPos() { return [cx, cy]; },
    ripple(x, y) {
      const r = document.createElement('div'); r.className = 'demo-ripple';
      r.style.left = x + 'px'; r.style.top = y + 'px';
      layer.appendChild(r); setTimeout(() => r.remove(), 700);
      cursor.classList.add('press'); setTimeout(() => cursor.classList.remove('press'), 220);
    },
    highlight(id, pad) {
      const el = document.querySelector('[data-demo-t="' + id + '"]');
      if (!el) return false;
      pad = pad == null ? 6 : pad;
      const box = document.createElement('div'); box.className = 'demo-hl'; layer.appendChild(box);
      const place = () => {
        if (!box.isConnected) return;
        const r = el.getBoundingClientRect();
        box.style.left = (r.left - pad) + 'px'; box.style.top = (r.top - pad) + 'px';
        box.style.width = (r.width + 2 * pad) + 'px'; box.style.height = (r.height + 2 * pad) + 'px';
        requestAnimationFrame(place);
      };
      place();
      requestAnimationFrame(() => box.classList.add('on'));
      hls.set(id, box);
      return true;
    },
    unhighlight() {
      for (const b of hls.values()) { b.classList.remove('on'); setTimeout(() => b.remove(), 300); }
      hls.clear();
    },
    lowerThird(o) {
      let lt = document.getElementById('demo-lt');
      if (lt) lt.remove();
      if (!o) return;
      lt = document.createElement('div'); lt.id = 'demo-lt';
      lt.innerHTML = (o.icon ? '<div class="ic"><img src="' + o.icon + '"></div>' : '') +
        '<div><div class="k">' + o.kicker + '</div><div class="t">' + o.title + '</div>' +
        (o.sub ? '<div class="s">' + o.sub + '</div>' : '') + '</div>';
      layer.appendChild(lt);
      requestAnimationFrame(() => requestAnimationFrame(() => lt.classList.add('on')));
    },
    lowerThirdHide() { const lt = document.getElementById('demo-lt'); if (lt) { lt.classList.remove('on'); setTimeout(() => lt.remove(), 500); } },
    card(html, navy) {
      let c = document.getElementById('demo-card');
      if (c) c.remove();
      c = document.createElement('div'); c.id = 'demo-card'; if (navy) c.classList.add('navy');
      c.innerHTML = html; layer.appendChild(c);
      // Sur fond bleu marine, les pixels presque transparents du détourage de la
      // mascotte dessinent un léger cadre : on les rend totalement transparents.
      if (navy) {
        c.querySelectorAll('img.mascot').forEach((img) => {
          const clean = () => {
            if (img.dataset.clean) return;
            try {
              const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
              const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
              const d = g.getImageData(0, 0, cv.width, cv.height);
              for (let i = 3; i < d.data.length; i += 4) if (d.data[i] < 48) d.data[i] = 0;
              g.putImageData(d, 0, 0); img.dataset.clean = '1'; img.src = cv.toDataURL('image/png');
            } catch (e) { /* image d'une autre origine : laissée telle quelle */ }
          };
          if (img.complete && img.naturalWidth) clean(); else img.addEventListener('load', clean, { once: true });
        });
      }
      requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add('on')));
    },
    cardStep(i) { const l = document.querySelectorAll('#demo-card .line')[i]; if (l) l.classList.add('on'); },
    cardHide() { const c = document.getElementById('demo-card'); if (c) { c.classList.remove('on'); setTimeout(() => c.remove(), 650); } },
    black(on) {
      let b = document.getElementById('demo-black');
      if (on && !b) { b = document.createElement('div'); b.id = 'demo-black'; layer.appendChild(b); }
      if (!on && b) b.remove();
    },
    // Une iframe par écran de téléphone : phonePreload la charge en avance, cachée,
    // pour que l'écran soit prêt quand le téléphone apparaît.
    phoneStage(html) {
      let s = document.getElementById('demo-phone-stage');
      if (!s) {
        s = document.createElement('div'); s.id = 'demo-phone-stage'; s.className = 'pre';
        s.innerHTML = '<div class="txt"></div><div id="demo-phone"></div>';
        layer.appendChild(s);
      }
      if (html) s.querySelector('.txt').innerHTML = html;
      return s;
    },
    phoneFrameEl(src) {
      const s = this.phoneStage();
      let f = [...s.querySelectorAll('iframe')].find((x) => x.dataset.src === src);
      if (!f) { f = document.createElement('iframe'); f.dataset.src = src; f.src = src; s.querySelector('#demo-phone').appendChild(f); }
      return f;
    },
    phonePreload(src) { this.phoneFrameEl(src); },
    phone(src, html) {
      const s = this.phoneStage(html);
      this.phoneFrameEl(src);
      this.phoneCurrent = src;
    },
    // Le téléphone n'apparaît qu'une fois son écran chargé : jamais de cadre blanc.
    phoneReady() {
      document.querySelectorAll('#demo-phone iframe').forEach((f) => f.classList.toggle('ready', f.dataset.src === this.phoneCurrent));
      const s = document.getElementById('demo-phone-stage');
      if (s && s.classList.contains('pre')) {
        s.classList.remove('pre');
        requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('on')));
      }
    },
    phoneHide() { const s = document.getElementById('demo-phone-stage'); if (s) { s.classList.remove('on'); setTimeout(() => s.remove(), 550); } },
  };
}

// ---------------------------------------------------------------- moteur
class Recorder {
  constructor(page) {
    this.page = page;
    this.inflight = 0;
    this.lastNet = Date.now();
    this.deadline = Infinity;
    this.skipped = [];
    this.scene = null;
    this.cuts = [];
    this.cutTotal = 0;
    this.cutting = false;
    page.on('request', (r) => { if (this.track(r)) { this.inflight++; this.lastNet = Date.now(); } });
    const done = (r) => { if (this.track(r)) { this.inflight = Math.max(0, this.inflight - 1); this.lastNet = Date.now(); } };
    page.on('requestfinished', done);
    page.on('requestfailed', done);
    page.on('pageerror', (e) => log('  erreur JS :', String(e.message).slice(0, 160)));
    page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) log('  HTTP', r.status(), r.url().replace(BASE, '').slice(0, 100)); });
  }

  track(r) { const t = r.resourceType(); return t === 'xhr' || t === 'fetch' || t === 'script' || t === 'document'; }

  left() { return this.deadline - Date.now(); }

  async sleep(ms) {
    const t = Math.max(0, Math.min(ms, this.left()));
    if (t > 0) await this.page.waitForTimeout(t);
  }

  async ev(fn, arg) {
    try { return await this.page.evaluate(fn, arg); } catch (e) { return null; }
  }

  async settle(max = 7000) {
    const t0 = Date.now();
    await this.page.waitForTimeout(250);
    while (Date.now() - t0 < max) {
      if (this.inflight === 0 && Date.now() - this.lastNet > 450) break;
      await this.page.waitForTimeout(100);
    }
    // contenu réel (pas une page blanche ni un simple indicateur de chargement)
    const ok = await this.page.waitForFunction(() => {
      const m = document.querySelector('main') || document.body;
      const busy = m.querySelector('.MuiCircularProgress-root, .MuiSkeleton-root');
      const txt = (m.innerText || '').trim();
      return txt.length > 60 && !busy && !/^Chargement|\nChargement/.test(txt.slice(0, 400));
    }, null, { timeout: Math.max(1500, max - (Date.now() - t0)) }).then(() => true).catch(() => false);
    return ok;
  }

  skip(a, why) {
    const s = `scène ${this.scene.id} : action ${a.type} « ${a.text || a.selector || a.route || ''} » passée (${why})`;
    this.skipped.push(s);
    log('  PASSÉE', s);
  }

  // Fige l'image courante (sans cadre de mise en évidence ni onde de clic) pendant le
  // chargement de l'écran suivant : ni page blanche ni squelette à l'image.
  async veilOn() {
    try {
      const buf = await this.page.screenshot({
        type: 'jpeg', quality: 82, timeout: 4000,
        style: '.demo-ripple,.demo-hl,#demo-veil{visibility:hidden !important}',
      });
      const kept = await this.ev((u) => window.__demo && window.__demo.veil(u), 'data:image/jpeg;base64,' + buf.toString('base64'));
      if (!kept) log('  voile non conservé (sessionStorage), taille', buf.length);
      this.veiled = true;
      this.veilT0 = Date.now();
    } catch (e) { log('  voile impossible :', String(e.message).slice(0, 80)); }
  }

  async veilOff() {
    if (!this.veiled) return;
    this.veiled = false;
    // Chargement long : on garde 0,4 s d'image figée et on coupe le reste au montage
    // (assemble.sh). L'horloge des scènes est décalée d'autant : le minutage reste exact.
    const now = Date.now();
    if (this.cutting && now - this.veilT0 > 900) {
      const a = this.veilT0 + 400, len = now - a;
      this.cuts.push([a / 1000, now / 1000]);
      this.cutTotal += len;
      this.deadline += len;
    }
    await this.page.waitForTimeout(150);
    await this.ev(() => window.__demo && window.__demo.veilOff());
    await this.page.waitForTimeout(300);
  }

  async navigate(route, opts = {}) {
    route = tpl(route);
    const p = this.page;
    const cur = new URL(p.url());
    this.navT0 = Date.now();
    if (cur.href.startsWith(BASE) && !opts.hard && !opts.noVeil && !this.veiled) await this.veilOn();
    if (!cur.href.startsWith(BASE) || opts.hard) {
      await p.goto(BASE + route, { waitUntil: 'domcontentloaded' }).catch(() => {});
    } else {
      await p.evaluate((r) => {
        window.scrollTo(0, 0);
        window.history.pushState({}, '', r);
        window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
      }, route).catch(() => {});
    }
    let ok = await this.settle();
    const url = new URL(p.url());
    if (url.pathname.startsWith('/login') && !route.startsWith('/login')) {
      log('  redirigé vers la connexion : nouvelle connexion');
      await this.login(SPEC.login, true);
      await p.goto(BASE + route, { waitUntil: 'domcontentloaded' }).catch(() => {});
      ok = await this.settle();
    }
    if (!ok) {
      log('  page vide après navigation, rechargement :', route);
      await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
      ok = await this.settle(9000);
      if (!ok) log('  ATTENTION page toujours vide :', route);
    }
    if (Date.now() - this.navT0 > 2500) log(`  chargement long (${Date.now() - this.navT0} ms) : ${route}`);
    await this.veilOff();
    await this.ev(() => window.__demo && window.__demo.cursorShow(true));
    return ok;
  }

  async locate(a) {
    const text = tpl(a.text);
    if (unresolved(text)) return null;
    const opts = { scope: a.scope, exact: a.exact, nth: a.nth, closest: a.closest };
    const tries = a.optional ? 2 : 6;
    for (let i = 0; i < tries; i++) {
      const id = await this.ev(([t, s, o]) => window.__demo && (t ? window.__demo.find(t, o) : window.__demo.mark(s, o)),
        [text || null, a.selector || null, opts]);
      if (id) return this.page.locator(`[data-demo-t="${id}"]`).first();
      await this.page.waitForTimeout(350);
    }
    return null;
  }

  async ensureVisible(loc) {
    const box = await loc.boundingBox().catch(() => null);
    if (!box) return null;
    const vh = VIEW.height;
    if (box.y < 70 || box.y + Math.min(box.height, vh * 0.6) > vh - 30) {
      await loc.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' })).catch(() => {});
      await this.page.waitForTimeout(900);
    }
    return loc.boundingBox().catch(() => null);
  }

  async moveTo(x, y) {
    const [px, py] = (await this.ev(() => window.__demo && window.__demo.cursorPos())) || [VIEW.width / 2, VIEW.height / 2];
    const dist = Math.hypot(x - px, y - py);
    const ms = Math.round(Math.max(380, Math.min(1100, dist * 0.85)));
    await this.ev(([x, y, ms]) => window.__demo && (window.__demo.cursorShow(true), window.__demo.cursorTo(x, y, ms)), [x, y, ms]);
    await this.page.mouse.move(x, y, { steps: Math.max(4, Math.round(ms / 40)) }).catch(() => {});
    await this.page.waitForTimeout(Math.max(0, ms - 120));
  }

  async pointAt(loc, where = 'center') {
    const box = await this.ensureVisible(loc);
    if (!box) return null;
    const x = Math.round(where === 'left' ? box.x + Math.min(24, box.width / 2) : box.x + box.width / 2);
    const y = Math.round(box.y + Math.min(box.height / 2, 40));
    await this.moveTo(x, y);
    return { x, y, box };
  }

  async clickAt(x, y, real = true) {
    await this.ev(([x, y]) => window.__demo && window.__demo.ripple(x, y), [x, y]);
    if (real) await this.page.mouse.click(x, y).catch(() => {});
    await this.page.waitForTimeout(250);
  }

  async login(cred, silent) {
    const p = this.page;
    if (!new URL(p.url()).pathname.startsWith('/login')) {
      await p.goto(BASE + '/login', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await this.settle();
    }
    await p.waitForSelector('#email', { timeout: 15000 });
    if (silent) {
      await p.fill('#email', cred.email);
      await p.fill('#password', cred.password);
      await p.click('button[type=submit]');
    } else {
      await this.typeInto(p.locator('#email'), cred.email, 55);
      await this.sleep(300);
      await this.typeInto(p.locator('#password'), cred.password, 50);
      await this.sleep(400);
      const btn = p.locator('button[type=submit]').first();
      const pt = await this.pointAt(btn);
      await this.veilOn();
      if (pt) await this.clickAt(pt.x, pt.y); else await btn.click();
    }
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 25000 }).catch(() => log('  ATTENTION connexion non confirmée'));
    const t = Date.now();
    await this.settle(12000);
    if (!silent) log(`  tableau de bord prêt en ${Date.now() - t} ms après la connexion`);
    await this.veilOff();
  }

  async typeInto(loc, value, base = 85) {
    const pt = await this.pointAt(loc, 'left');
    if (pt) await this.clickAt(pt.x, pt.y); else await loc.click().catch(() => {});
    await loc.fill('').catch(() => {});
    for (const ch of value) {
      await this.page.keyboard.type(ch);
      await this.page.waitForTimeout(Math.round(base * (0.6 + rnd() * 0.9)));
    }
  }

  // ------------------------------------------------------------ actions
  async run(a) {
    const p = this.page;
    switch (a.type) {
      case 'wait':
        return this.sleep(a.ms);

      case 'goto':
        return this.navigate(a.route, { hard: a.hard });

      case 'nav': { // clic dans la barre latérale, sinon navigation directe
        const loc = await this.locate({ ...a, scope: 'nav', exact: true, optional: true });
        if (loc) {
          const pt = await this.pointAt(loc, 'left');
          if (pt) { await this.clickAt(pt.x, pt.y, false); }
        }
        return this.navigate(a.route);
      }

      case 'open': { // désigner la ligne de la liste, puis ouvrir la fiche
        if (a.text) {
          const loc = await this.locate({ ...a, optional: true });
          if (loc) { const pt = await this.pointAt(loc); if (pt) { await this.sleep(250); await this.clickAt(pt.x, pt.y, false); } }
        }
        const route = tpl(a.route);
        if (unresolved(route)) return this.skip(a, 'identifiant inconnu');
        return this.navigate(route);
      }

      case 'highlight':
      case 'click':
      case 'hover': {
        const loc = await this.locate(a);
        if (!loc) return this.skip(a, 'libellé introuvable');
        const pt = await this.pointAt(loc, a.point || 'center');
        if (!pt) return this.skip(a, 'élément hors écran');
        if (a.type === 'click') {
          await this.sleep(200);
          if (a.navigates) await this.veilOn();
          await this.clickAt(pt.x, pt.y);
          if (a.navigates) { await this.settle(); await this.veilOff(); } else await p.waitForTimeout(400);
          if (a.ms) await this.sleep(a.ms);
          return;
        }
        if (a.type === 'hover') return this.sleep(a.ms || 900);
        const id = await loc.getAttribute('data-demo-t').catch(() => null);
        await this.ev(([id, pad]) => window.__demo && window.__demo.highlight(id, pad), [id, a.pad]);
        await this.sleep(a.ms || 2500);
        await this.ev(() => window.__demo && window.__demo.unhighlight());
        return this.sleep(250);
      }

      case 'scroll': {
        if (a.to) {
          const loc = await this.locate({ text: a.to, scope: a.scope, optional: true });
          if (!loc) return this.skip(a, 'libellé introuvable');
          await loc.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'start' })).catch(() => {});
          await p.waitForTimeout(500);
          await this.ev(() => window.scrollBy({ top: -110, behavior: 'smooth' }));
          return this.sleep(a.ms || 900);
        }
        // défilement doux par petites étapes (molette)
        const total = a.y || 400;
        const steps = Math.max(6, Math.round(Math.abs(total) / 40));
        const [cx, cy] = (await this.ev(() => window.__demo && window.__demo.cursorPos())) || [900, 450];
        await p.mouse.move(cx, cy).catch(() => {});
        for (let i = 0; i < steps && this.left() > 100; i++) {
          await p.mouse.wheel(0, total / steps).catch(() => {});
          await p.waitForTimeout(28);
        }
        return this.sleep(a.ms || 700);
      }

      case 'scroll_top':
        await this.ev(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
        return this.sleep(a.ms || 800);

      case 'type': {
        const loc = await this.locate(a);
        if (!loc) return this.skip(a, 'champ introuvable');
        await this.typeInto(loc, tpl(a.value), a.delay || 95);
        if (a.settle) await this.settle(4000);
        return this.sleep(a.ms || 400);
      }

      case 'press':
        await p.keyboard.press(a.key).catch(() => {});
        return this.sleep(a.ms || 400);

      case 'login':
        return this.login(a, false);

      case 'title_card':
        return this.titleCard(a);

      case 'card_hide':
        await this.ev(() => window.__demo && window.__demo.cardHide());
        return this.sleep(a.ms || 650);

      case 'phone': {
        const html = phoneHtml(a);
        await this.ev(() => window.__demo && window.__demo.cursorShow(false));
        await this.ev(([src, html]) => window.__demo.phone(src, html), [BASE + tpl(a.route), html]);
        await p.waitForTimeout(400);
        this.phoneRoute = tpl(a.route);
        const frame = await this.phoneFrame(tpl(a.route));
        if (frame) {
          await frame.waitForFunction(() => (document.querySelector('main') || document.body).innerText.trim().length > 60, null, { timeout: 12000 }).catch(() => log('  téléphone : contenu non chargé', a.route));
          await frame.waitForFunction(() => !document.querySelector('.MuiSkeleton-root, .MuiCircularProgress-root'), null, { timeout: 6000 }).catch(() => {});
          await frame.waitForTimeout(300);
        }
        await this.ev(() => window.__demo && window.__demo.phoneReady());
        return this.sleep(a.ms || 1500);
      }

      case 'phone_preload':
        await this.ev((src) => window.__demo && window.__demo.phonePreload(src), BASE + tpl(a.route));
        return;

      case 'phone_scroll': {
        const frame = this.phoneRoute ? await this.phoneFrame(this.phoneRoute) : null;
        if (frame) await frame.evaluate((y) => { const s = document.scrollingElement; s.scrollBy({ top: y, behavior: 'smooth' }); }, a.y || 400).catch(() => {});
        return this.sleep(a.ms || 1500);
      }

      case 'phone_hide':
        await this.ev(() => window.__demo && window.__demo.phoneHide());
        await this.ev(() => window.__demo && window.__demo.cursorShow(true));
        return this.sleep(a.ms || 600);

      default:
        return this.skip(a, 'type inconnu');
    }
  }

  async phoneFrame(route) {
    for (let i = 0; i < 40; i++) {
      const f = this.page.frames().find((fr) => fr !== this.page.mainFrame() && fr.url().startsWith(BASE + route.split('?')[0]));
      if (f) return f;
      await this.page.waitForTimeout(150);
    }
    return null;
  }

  async titleCard(a) {
    const html = cardHtml(a);
    await this.ev(() => window.__demo && window.__demo.cursorShow(false));
    await this.ev(([h, navy]) => window.__demo.card(h, navy), [html, !!a.navy]);
    if (a.lines) {
      const step = a.line_ms || 1800;
      await this.sleep(a.first_line_ms || 1200);
      for (let i = 0; i < a.lines.length; i++) {
        await this.ev((i) => window.__demo.cardStep(i), i);
        await this.sleep(step);
      }
      await this.sleep(Math.max(0, (a.ms || 0) - (a.first_line_ms || 1200) - step * a.lines.length));
    } else {
      await this.sleep(a.ms || 5000);
    }
    if (!a.keep) {
      await this.ev(() => window.__demo && window.__demo.cardHide());
      await this.page.waitForTimeout(650);
      await this.ev(() => window.__demo && window.__demo.cursorShow(true));
    }
  }
}

// Coordonnées du carton final : variables d'environnement, sinon scenes.json (vide par défaut).
const ENV_CONTACT = ['DEMO_CONTACT_EMAIL', 'DEMO_CONTACT_PHONE', 'DEMO_CONTACT_WEB']
  .map((k) => (process.env[k] || '').trim()).filter(Boolean);

const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ICON_ROW = ['reception', 'patient', 'consultation', 'laboratory', 'imaging', 'dispensing', 'maternity', 'vaccination', 'hospitalization', 'medical-document', 'patient-followup']
  .map((n) => `<span><img src="/icon/${n}.svg"></span>`).join('') + '<span><img src="/icon/bill.png"></span><span><img src="/icon/analysis.png"></span>';
const BRAND = '<div class="brand"><div class="av"><img src="/mascote/procura_avatar.png"></div><div class="nm">Procura <b>Santé</b></div></div>';

function cardHtml(a) {
  const mascot = `<img class="mascot" src="/mascote/${a.mascot || 'Procura_happy'}.png">`;
  if (a.variant === 'problem') {
    const lines = (a.lines || []).map((l) => `<div class="line"><span><img src="${l.icon}"></span><div>${esc(l.text)}</div></div>`).join('');
    return `<div class="wrap"><div><h1>${esc(a.title)}</h1><p class="sub">${esc(a.subtitle)}</p><div class="lines">${lines}</div></div></div>`;
  }
  if (a.variant === 'outro') {
    const list = ENV_CONTACT.length ? ENV_CONTACT : (a.contact || []).filter(Boolean);
    const contact = list.length ? `<div class="contact">${list.map((c) => `<div>${esc(c)}</div>`).join('')}</div>` : '';
    return `<div class="wrap">${mascot}<div>${BRAND}<h1>${esc(a.title)}</h1><p class="sub">${esc(a.subtitle)}</p>` +
      `${contact}</div></div><div class="foot">${esc(a.foot || '')}</div>`;
  }
  return `<div class="wrap">${mascot}<div>${BRAND}<h1>${esc(a.title)}</h1><p class="sub">${esc(a.subtitle)}</p>` +
    `<div class="icons">${ICON_ROW}</div></div></div><div class="foot">${esc(a.foot || '')}</div>`;
}

function phoneHtml(a) {
  const check = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const rows = (a.points || []).map((r) => `<div class="row"><span>${r.icon ? `<img src="${r.icon}">` : check}</span><div>${esc(r.text)}</div></div>`).join('');
  return `<h2>${esc(a.title || '')}</h2>${rows}`;
}

// ---------------------------------------------------------------- préparation
// Avant le tournage, un onglet hors champ se connecte et ouvre une fois chaque écran
// filmé : le serveur Vite a déjà transformé les modules et le backend a chauffé ses
// requêtes. Puis il se déconnecte, pour que la connexion de la scène 01 soit filmée.
async function warmUp(ctx, scenes) {
  const t = Date.now();
  const routes = [];
  for (const s of scenes) {
    for (const a of s.actions) {
      if (['goto', 'nav', 'open', 'phone'].includes(a.type) && a.route) {
        const r = tpl(a.route);
        if (!unresolved(r) && !routes.includes(r)) routes.push(r);
      }
    }
  }
  const page = await ctx.newPage();
  const R = new Recorder(page);
  R.scene = { id: 'prep' };
  try {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
    await R.settle();
    await R.login(SPEC.login, true);
    for (const r of routes) await R.navigate(r, { noVeil: true });
    await R.navigate('/dashboard', { noVeil: true });
  } catch (e) { log('  préparation incomplète :', String(e.message).slice(0, 120)); }
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }).catch(() => {});
  await page.close();
  log(`Préparation : ${routes.length} écrans ouverts hors champ en ${Math.round((Date.now() - t) / 1000)} s`);
}

// ---------------------------------------------------------------- programme principal
(async () => {
  const scenes = SPEC.scenes;
  log(`Procura Santé : ${scenes.length} scènes, ${SPEC.total_duration} s, ${BASE}, fenêtre ${VIEW.width}x${VIEW.height} x${DSF.toFixed(3)}`);
  log('Identifiants :', Object.keys(IDS).join(', ') || 'aucun');

  // LANG/LANGUAGE : les champs date natifs de Chromium s'affichent en JJ/MM/AAAA.
  const browser = await chromium.launch({ env: { ...process.env, LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr', LC_ALL: 'fr_FR.UTF-8' } });
  const ctxOpts = {
    viewport: VIEW, deviceScaleFactor: DSF, locale: 'fr-FR', timezoneId: 'Africa/Douala',
  };
  if (!NO_VIDEO && ENGINE === 'recordvideo') ctxOpts.recordVideo = { dir: path.join(OUT, 'raw'), size: VIDEO };
  const ctx = await browser.newContext(ctxOpts);
  await ctx.addInitScript(overlayInit);
  // Pas de visite guidée ni de fenêtres d'accueil pendant le tournage.
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('tutorial_completed', 'true');
      localStorage.setItem('onboarding_completed', 'true');
      localStorage.setItem('pwa-install-dismissed', String(Date.now()));
    } catch (e) { /* stockage indisponible */ }
  });
  if (!process.env.DEMO_NO_WARMUP) await warmUp(ctx, scenes.filter((s) => !ONLY || ONLY.includes(s.id)));
  const page = await ctx.newPage();
  const tVideo = Date.now();
  const R = new Recorder(page);

  // Capture image par image (moteur screencast) : chaque image reçue est écrite
  // sur disque avec son heure ; les images identiques ne sont pas renvoyées par
  // Chromium, assemble.sh tient donc chaque image jusqu'à la suivante.
  const frames = [];
  let cdp = null;
  const FR_DIR = path.join(OUT, 'frames');
  if (!NO_VIDEO && ENGINE === 'screencast') {
    fs.rmSync(FR_DIR, { recursive: true, force: true });
    fs.mkdirSync(FR_DIR, { recursive: true });
    cdp = await ctx.newCDPSession(page);
    cdp.on('Page.screencastFrame', (f) => {
      const recv = Date.now() / 1000;
      const ts = f.metadata && f.metadata.timestamp && Math.abs(f.metadata.timestamp - recv) < 2 ? f.metadata.timestamp : recv;
      const name = String(frames.length).padStart(6, '0') + '.jpg';
      fs.writeFileSync(path.join(FR_DIR, name), Buffer.from(f.data, 'base64'));
      frames.push([name, Math.round(ts * 1000) / 1000]);
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VIDEO.width, maxHeight: VIDEO.height, everyNthFrame: 1 });
  }

  // Préparation hors champ : écran noir (repère de synchronisation pour assemble.sh)
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__demo && window.__demo.black(true)).catch(() => {});
  await R.settle();
  await page.evaluate(() => window.__demo && window.__demo.black(true)).catch(() => {});
  const selected = ONLY ? scenes.filter((s) => ONLY.includes(s.id)) : scenes;
  if (ONLY && !selected.some((s) => s.actions.some((a) => a.type === 'login'))) {
    await R.login(SPEC.login, true);
    await page.evaluate(() => window.__demo && window.__demo.black(true)).catch(() => {});
  }
  await page.waitForTimeout(1500);

  const t0 = Date.now() + 200;
  const offset0 = selected.length ? selected[0].start : 0;
  const timeline = {
    created: new Date().toISOString(), engine: NO_VIDEO ? 'none' : ENGINE, base_url: BASE, viewport: VIEW, device_scale_factor: DSF, video_size: VIDEO,
    lead_seconds: (t0 - tVideo) / 1000, scenes: [],
  };
  await page.waitForTimeout(Math.max(0, t0 - Date.now()));
  await page.evaluate(() => window.__demo && window.__demo.black(false)).catch(() => {});

  R.cutting = !NO_VIDEO && ENGINE === 'screencast';
  for (const s of selected) {
    const target = t0 + R.cutTotal + (s.start - offset0) * 1000;
    let end = target + s.duration * 1000;
    if (Date.now() < target) await page.waitForTimeout(target - Date.now());
    const real = Date.now();
    log(`Scène ${s.id} (${s.start}s, ${s.duration}s) ${s.title}  décalage ${(real - target)} ms`);
    R.scene = s;
    R.deadline = end - 350;
    if (s.lower_third !== false) {
      await R.ev((o) => window.__demo && window.__demo.lowerThird(o), {
        kicker: `${s.id} / ${String(scenes.length).padStart(2, '0')}`, title: esc(s.short_title || s.title), sub: esc(s.lower_third_sub || ''), icon: s.icon,
      });
    }
    let ltHidden = false;
    const ltTimer = setTimeout(() => { ltHidden = true; R.ev(() => window.__demo && window.__demo.lowerThirdHide()); }, s.lower_third_ms || 5500);
    const cut0 = R.cutTotal;
    for (const a of s.actions) {
      if (R.left() < 250 && !a.always) { R.skip(a, 'durée de scène atteinte'); continue; }
      const t = Date.now();
      try {
        await R.run(a);
      } catch (e) {
        R.skip(a, 'erreur : ' + String(e.message).split('\n')[0].slice(0, 120));
      }
      if (Date.now() - t > 9000) log(`  action lente ${a.type} : ${Date.now() - t} ms`);
    }
    clearTimeout(ltTimer);
    end += R.cutTotal - cut0;
    if (!ltHidden) await R.ev(() => window.__demo && window.__demo.lowerThirdHide());
    const slack = end - Date.now();
    timeline.scenes.push({ id: s.id, title: s.title, start: s.start, duration: s.duration, real_start: (real - t0 - cut0) / 1000 + offset0, cut_seconds: (R.cutTotal - cut0) / 1000, hold_seconds: Math.round(slack) / 1000 });
    log(`  fin de scène, maintien ${Math.round(slack)} ms`);
    if (slack > 0) await page.waitForTimeout(slack);
  }
  timeline.end_seconds = (Date.now() - t0) / 1000;
  timeline.skipped = R.skipped;
  if (cdp) {
    await cdp.send('Page.stopScreencast').catch(() => {});
    await page.waitForTimeout(300);
    const meta = { t0: t0 / 1000, end: t0 / 1000 + timeline.end_seconds, fps: 30, size: VIDEO, cuts: R.cuts, frames };
    log(`Coupes de chargement : ${R.cuts.length}, ${(R.cutTotal / 1000).toFixed(1)} s retirées au montage`);
    fs.writeFileSync(path.join(OUT, 'frames.json'), JSON.stringify(meta));
    timeline.frames = path.join(OUT, 'frames.json');
    log(`Images capturées : ${frames.length} (${(frames.length / Math.max(1, timeline.end_seconds)).toFixed(1)} i/s en moyenne)`);
  }

  const video = page.video();
  await ctx.close();
  await browser.close();
  if (video) {
    const src = await video.path();
    const dst = path.join(OUT, 'demo_raw.webm');
    fs.renameSync(src, dst);
    timeline.video = dst;
    log('Vidéo brute :', dst);
  }
  fs.writeFileSync(path.join(OUT, 'timeline.json'), JSON.stringify(timeline, null, 1));
  fs.writeFileSync(path.join(OUT, 'record.log'), logLines.join('\n') + '\n');
  log(`Terminé. ${R.skipped.length} action(s) passée(s). Chronologie : ${path.join(OUT, 'timeline.json')}`);
})().catch((e) => { console.error(e); process.exit(1); });
