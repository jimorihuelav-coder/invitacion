/* «Bosque de Invierno»: la página continua que aparece cuando se abre el velo del sobre.
   La arma el molde en PHP (secciones, piezas y textos); aquí solo va el movimiento:
   bosque con profundidad, apariciones, la mariposa guía, destellos al bajar, niebla, lluvia de sobres y los juegos con el dedo.
   API para revisar y grabar: window.TARJETA = { lista, alto, irA(y), tiempo(ms) }. Con ?grabar=1 nada corre solo. */
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  const GRABAR = Q.get('grabar') === '1';
  const LARGA = false;
  const QUIETO = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CON_ENTRADA = !!document.getElementById('entrada');

  // ---------- utilidades ----------
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, p) => a + (b - a) * p;
  const sstep = (a, b, x) => { const p = clamp((x - a) / (b - a)); return p * p * (3 - 2 * p); };
  const eOC = p => 1 - Math.pow(1 - clamp(p), 3);
  const eIO = p => 0.5 - 0.5 * Math.cos(Math.PI * clamp(p));
  const bez = (a, b, c, d, u) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a, b) { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  const el = (tag, cls, padre, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (padre) padre.appendChild(e); return e; };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ---------- lo que pintó el molde ----------
  const root = document.documentElement;
  const main = document.getElementById('lienzo');
  const tira = { style: {}, remove() {} };
  const cv = document.getElementById('brillos'), cx = cv.getContext('2d');
  const guiaCapa = document.getElementById('guiaCapa');
  const DAT = k => { try { return JSON.parse(main.dataset[k] || 'null'); } catch (e) { return null; } };
  const ALAS_URL = DAT('alas') || [];
  const NIEBLA_URL = DAT('niebla') || [];
  const F = { 'fondo-bosque-tile': { src: (document.getElementById('bosque') || {}).dataset ? document.getElementById('bosque').dataset.tile : '', w: 720, h: 1120 } };

  // ---------- imágenes diferidas: la tarjeta no compite con la entrada ----------
  const DIF = [];
  function diferir(im, src, S) { if (!src) return; if (GRABAR || !CON_ENTRADA && !S) { im.src = src; return; } DIF.push({ im, src, S }); }
  let portadaPedida = false;
  function pedirPortada() { if (portadaPedida) return; portadaPedida = true; for (let i = DIF.length - 1; i >= 0; i--) if (!DIF[i].S || DIF[i].S.id === 'inicio') { DIF[i].im.src = DIF[i].src; DIF.splice(i, 1); } }
  function cargarCerca(sy) {
    if (!DIF.length || (!libre && CON_ENTRADA && sy < G.vh * 0.25)) return;
    for (let i = DIF.length - 1; i >= 0; i--) { const d = DIF[i]; const top = d.S && d.S.top != null ? d.S.top : 0; if (!d.S || top < sy + G.vh * 2.2) { d.im.src = d.src; DIF.splice(i, 1); } }
  }
  window.addEventListener('entrada:etapa', e => { if (e.detail === 'apertura') pedirPortada(); });

  // ---------- descubrir las secciones ----------
  const SECS = [], REVS = [], LUCES = [], TEXTOS = [], TITULOS = [];
  let s1 = null, caja1 = null, fondo1 = null, desliza = null, sobresSec = null;
  function descubrir() {
    s1 = document.getElementById('inicio');
    caja1 = s1.querySelector('.caja'); fondo1 = s1.querySelector('.fondo1'); desliza = s1.querySelector('.tj-desliza');
    main.querySelectorAll(':scope > section.sec').forEach(sec => {
      const S = { id: sec.id, el: sec, hojaEl: sec.querySelector('.hoja') || sec, caja: sec.id === 'inicio', final: !!sec.dataset.final, perca: null };
      if (sec.dataset.perca) S.perca = sec.dataset.perca.split(',').map(Number);
      SECS.push(S);
      sec.querySelectorAll('[data-src]').forEach(im => diferir(im, im.dataset.src, S));
      sec.querySelectorAll('.tj-luz').forEach((l, k) => LUCES.push({ el: l, sec: S, k, tipo: l.dataset.tipo || (l.classList.contains('azul') ? 'azul' : '') }));
      if (sec.dataset.sobres) { S.atras = sec.querySelector('.sobres.atras'); S.delante = sec.querySelector('.sobres.delante'); S.lista = JSON.parse(sec.dataset.sobres || '[]'); sobresSec = S; }
    });
    main.querySelectorAll('.tj-rev').forEach(e => { REVS.push(e); if (e.classList.contains('txt') && getComputedStyle(e).transform !== 'none') e.dataset.base = 'translateY(-50%)'; if (e.classList.contains('colores')) e.dataset.base = 'translateY(-50%)'; });
    main.querySelectorAll('.txt, .flujo p, .flujo li, .flujo h2, .cuenta b, .cuenta small').forEach(e => TEXTOS.push(e));
    main.querySelectorAll('.tit').forEach(e => TITULOS.push(e));
    nieblas();
  }
  // niebla azul en los empalmes entre secciones
  const NUBES = [];
  function nieblas() {
    if (!NIEBLA_URL.length) return;
    const capa = el('div', '', main); capa.id = 'nieblas';
    const r = rng(77);
    SECS.forEach((S, k) => {
      if (k === 0) return;
      for (let j = 0; j < 2; j++) {
        const im = el('img', '', capa); im.alt = ''; im.decoding = 'async'; diferir(im, NIEBLA_URL[(k * 2 + j) % NIEBLA_URL.length], S);
        NUBES.push({ el: im, S, lado: j ? 1 : -1, x: j ? 0.78 + r() * 0.1 : 0.22 - r() * 0.1, dy: (r() - 0.5) * 0.08, a: 0.11 + r() * 0.07, giro: r() * 360, vel: 0.1 + r() * 0.08, ph: r() * 6.28 });
      }
    });
  }
  // textos que se achican solos si los datos son largos (data-mh = alto máximo en fracción de su hoja)
  function ajustarTextos() {
    main.querySelectorAll('.txt[data-mh]').forEach(e => {
      const hj = e.closest('.hoja'); if (!hj || !hj.offsetHeight) return;
      const max = +e.dataset.mh * hj.offsetHeight; let k = 1;
      e.style.setProperty('--k', 1);
      for (let i = 0; i < 14 && (e.offsetHeight > max + 1 || e.scrollWidth > e.clientWidth + 1) && k > 0.42; i++) { k -= 0.05; e.style.setProperty('--k', k.toFixed(2)); }
    });
  }

  const G = { vw: 0, vh: 0, W: 0, L: 0, Hh: 0, dpr: 1, alto: 0 };
  const RECTS = [];           // cajas de texto (para que ni la mariposa ni los destellos los tapen)
  const PERCAS = [];          // posaderos de la mariposa
  let s1caja = { L: 0, W: 0, H: 0 };
  function medir(forzar) {
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (!forzar && vw === G.vw && Math.abs(vh - G.vh) < G.vh * 0.3) return false;   // en el celular el alto cambia al bajar: no rehacer nada por eso
    G.vw = vw; G.vh = vh; G.W = Math.min(vw, 480); G.L = (vw - G.W) / 2; G.Hh = G.W * 16 / 9; G.dpr = Math.min(window.devicePixelRatio || 1, 2);
    root.classList.toggle('ancha', vw > G.W + 2);
    // tira del bosque: tantas repeticiones como quepan en la pantalla + una
    const t = F['fondo-bosque-tile'];
    G.tile = G.W * t.h / t.w;
    if (LARGA) { tira.style.backgroundImage = `url(${t.src})`; tira.style.height = (Math.ceil((vh * 1.4) / G.tile) + 2) * G.tile + 'px'; }
    else {
      if (!cvB) { cvB = document.createElement('canvas'); cvB.className = 'lienzo'; document.getElementById('bosque').appendChild(cvB); cxB = cvB.getContext('2d'); tira.remove(); tileImg = new Image(); tileImg.decoding = 'async'; tileImg.onload = () => { fondoHecho = -1; pintarFondo(window.scrollY); }; diferir(tileImg, t.src, SECS[0]); }
      const bh = document.getElementById('bosque').clientHeight || vh;
      cvB.width = Math.round(G.W * G.dpr); cvB.height = Math.round(bh * G.dpr); fondoHecho = -1;
    }
    cv.width = Math.round(vw * G.dpr); cv.height = Math.round(vh * G.dpr);
    partirRenglones();
    ajustarTextos();
    const sy = window.scrollY;
    // portada
    // el arco se ajusta al ancho visible: si la caja 9:16 es más ancha que la columna, el arco (con sus ramos) se achica para caber entero
    const cw = caja1.offsetWidth, kArco = Math.min(1, (G.W * 0.985) / (0.93 * cw));
    caja1.querySelector('.hoja').style.transform = kArco < 0.999 ? `scale(${kArco.toFixed(4)})` : '';
    caja1.querySelector('.hoja').style.transformOrigin = '50.4% 48.5%';
    const r1 = caja1.getBoundingClientRect(); s1caja = { L: r1.left + window.scrollX, W: caja1.offsetWidth, H: caja1.offsetHeight, T: r1.top + sy };
    SECS.forEach(S => { const r = S.hojaEl.getBoundingClientRect(); S.top = S.el.getBoundingClientRect().top + sy; S.hTop = S.caja ? s1caja.T : r.top + sy; S.hL = S.caja ? s1caja.L : G.L; S.hW = S.caja ? s1caja.W : G.W; S.hH = S.caja ? s1caja.H : G.Hh; S.alto = S.el.offsetHeight; S.visible = S.alto > 0; });
    PERCAS.length = 0;
    SECS.forEach(S => { if (!S.perca || !S.visible) return; let [x, y] = S.perca; if (S.caja) { x = 0.504 + (x - 0.504) * kArco; y = 0.485 + (y - 0.485) * kArco; } PERCAS.push({ x: S.hL + x * S.hW, y: S.hTop + y * S.hH, S }); });
    // cada sección queda centrada en la pantalla cuando la mariposa se posa en ella
    const fin = Math.max(0, document.documentElement.scrollHeight - G.vh);
    PERCAS.forEach((P, k) => { P.ancla = k === 0 ? 0 : P.S.final ? fin : clamp(P.S.top + P.S.alto / 2 - G.vh / 2, 0, fin); });
    for (let k = 1; k < PERCAS.length; k++) PERCAS[k].ancla = Math.max(PERCAS[k].ancla, PERCAS[k - 1].ancla + 200);
    RECTS.length = 0;
    // cajas ajustadas a las letras (cada renglón), no a la caja entera del párrafo
    const rg = document.createRange();
    TEXTOS.forEach(e => { rg.selectNodeContents(e); [...rg.getClientRects()].forEach(r => { if (r.width > 2 && r.height > 2) RECTS.push({ x0: r.left, y0: r.top + sy, x1: r.right, y1: r.bottom + sy }); }); });
    // los títulos dibujados y los íconos de vestimenta también se esquivan (la mariposa no se posa encima)
    main.querySelectorAll('img.pz').forEach(im => { if (/^iconos-/.test(im.dataset.pieza || '')) { const r = im.getBoundingClientRect(); if (r.width > 2) RECTS.push({ x0: r.left, y0: r.top + sy, x1: r.right, y1: r.bottom + sy }); } });
    // nubes de niebla
    G.nb = Math.min(G.W * 1.25, 512 / Math.max(1, window.devicePixelRatio || 1));
    NUBES.forEach(n => { n.size = G.W * 1.25; n.el.style.width = n.el.style.height = G.nb + 'px'; n.y = n.S.top + n.dy * G.Hh; });
    G.alto = document.documentElement.scrollHeight;
    if (LARGA) { const bq = document.getElementById('bosque'); bq.style.position = 'absolute'; bq.style.height = G.alto + 'px'; tira.style.height = (Math.ceil(G.alto / G.tile) + 1) * G.tile + 'px'; }
    return true;
  }
  // los párrafos entran renglón por renglón: se parten en renglones según el ancho real
  function partirRenglones() {
    main.querySelectorAll('[data-renglones]').forEach(e => {
      if (!e.dataset.original) e.dataset.original = e.textContent;
      const pal = e.dataset.original.split(' ');
      e.innerHTML = pal.map(w => `<span>${esc(w)}</span>`).join(' ');
      const filas = []; let top = null;
      [...e.children].forEach(sp => { const t = sp.offsetTop; if (top === null || Math.abs(t - top) > 2) { filas.push([]); top = t; } filas[filas.length - 1].push(sp.textContent); });
      e.innerHTML = filas.map(f => `<span class="renglon" style="display:block">${esc(f.join(' '))}</span>`).join('');
    });
  }

  // ---------- reloj, estado ----------
  let reloj = 0, ultimoScroll = 0, velScroll = 0, libre = !CON_ENTRADA, arrancado = false;
  const azar = rng(2611);
  // apariciones
  function revisarApariciones(sy) {
    for (const e of REVS) {
      if (e._tv != null) continue;
      if (QUIETO) { e._tv = -1e9; continue; }
      const r = e._y != null ? e._y : (e._y = e.getBoundingClientRect().top + window.scrollY);
      // las imágenes se piden con tiempo (2,5 pantallas antes) y no aparecen hasta estar cargadas: nada entra de golpe
      const im = e.tagName === 'IMG' ? e : e.querySelector && e.querySelector('img');
      if (im && !(im.getAttribute('src') && im.complete && im.naturalWidth)) continue;
      if (r < sy + G.vh * 0.9 && libre) e._tv = reloj + Math.min((+e.dataset.orden || 0) * 90, 450);
    }
  }
  function pintarApariciones() {
    for (const e of REVS) {
      if (e._fin) continue;
      if (e._tv == null) continue;
      const p = clamp((reloj - e._tv) / 1050);
      const sube = (+e.dataset.sube || 20) * (1 - eOC(p));
      const base = e.dataset.base || '';
      if (p >= 1) { e.classList.add('visto'); e.style.opacity = ''; e.style.transform = base; e._fin = true; continue; }
      e.style.opacity = eOC(p).toFixed(3);
      e.style.transform = `${base} translateY(${sube.toFixed(2)}px)`;
      // renglón por renglón
      if (e.dataset.renglones) [...e.children].forEach((r, k) => { const q = clamp((reloj - e._tv - k * 150) / 800); r.style.opacity = eOC(q).toFixed(3); r.style.transform = `translateY(${(10 * (1 - eOC(q))).toFixed(2)}px)`; });
    }
    // el título recibe un barrido de brillo dorado al aparecer
    for (const t of TITULOS) {
      const ref = t._tv != null ? t : t.closest('.tj-rev');
      if (!ref || ref._tv == null || t._barrido) continue;
      const p = clamp((reloj - ref._tv - 450) / 1500);
      if (p <= 0) continue;
      t.style.setProperty('--bx', lerp(160, -60, eIO(p)).toFixed(1) + '%');
      if (p >= 1) { t.style.setProperty('--bx', '160%'); t._barrido = true; }
    }
  }

  // ---------- la mariposa guía ----------
  const guia = { el: null, izq: null, der: null, x: 0, y: 0, vx: 0, vy: 0, ang: 0, fase: 0, s: 0.45, base: 100, lista: false, esc: 1 };
  function crearGuia() {
    if (guia.el) return;
    const m = el('div', 'mp', guiaCapa); const iz = el('img', 'izq', m), de = el('img', 'der', m);
    iz.src = ALAS_URL[0] || ''; de.src = ALAS_URL[1] || ''; iz.alt = de.alt = '';
    const base = 0.3 * s1caja.W; Object.assign(m.style, { width: base + 'px', height: base + 'px', perspective: base * 2.6 + 'px' });
    const P = PERCAS[0];
    Object.assign(guia, { el: m, izq: iz, der: de, base, s: 0.135 / 0.3, x: P.x, y: P.y, lista: true });
  }
  function recibirGuia(g) {
    Object.assign(guia, { el: g.el, izq: g.izq, der: g.der, x: g.x, y: g.y, vx: 0, vy: 0, ang: g.ang, base: g.base, s: g.s, lista: true, fase: Math.asin(clamp((g.ala - 44) / 30, -1, 1)) });
  }
  function objetivo(sy) {
    const P = PERCAS; if (!P.length) return [guia.x, guia.y];
    if (sy <= P[0].ancla) return [P[0].x, P[0].y];
    for (let k = 0; k < P.length - 1; k++) {
      const a = P[k], b = P[k + 1];
      if (sy < b.ancla) {
        const u = sstep(0.16, 0.84, (sy - a.ancla) / (b.ancla - a.ancla));
        const ax = (a.x - G.L) / G.W, bx = (b.x - G.L) / G.W;
        const lado = ax > 0.6 ? 0.92 : ax < 0.4 ? 0.08 : bx > 0.6 ? 0.92 : bx < 0.4 ? 0.08 : (k % 2 ? 0.92 : 0.08);
        const sx = G.L + lado * G.W, dy = b.y - a.y;
        return [bez(a.x, sx, sx, b.x, u), bez(a.y, a.y + dy * 0.28, a.y + dy * 0.72, b.y, u)];
      }
    }
    const z = P[P.length - 1]; return [z.x, z.y];
  }
  function apartarDeTextos(x, y, r) {
    for (const R of RECTS) {
      if (x > R.x0 - r && x < R.x1 + r && y > R.y0 - r && y < R.y1 + r) {
        const izq = R.x0 - r, der = R.x1 + r;
        const nx = Math.abs(x - izq) < Math.abs(der - x) ? izq : der;
        x = clamp(nx, G.L + 0.07 * G.W, G.L + 0.93 * G.W);
      }
    }
    return x;
  }
  function pasoGuia(dt, sy) {
    if (!guia.lista) return;
    const h = dt / 1000;
    let [tx, ty] = objetivo(sy);
    const r = guia.base * guia.s * 0.5 + 4;
    tx = apartarDeTextos(tx, ty, r);
    // resorte (vuela para alcanzar el punto; frena al llegar)
    const w0 = 2 * Math.PI * 1.35, z = 0.82;
    const ax = w0 * w0 * (tx - guia.x) - 2 * z * w0 * guia.vx, ay = w0 * w0 * (ty - guia.y) - 2 * z * w0 * guia.vy;
    guia.vx += ax * h; guia.vy += ay * h;
    const vmax = 1400; const v = Math.hypot(guia.vx, guia.vy); if (v > vmax) { guia.vx *= vmax / v; guia.vy *= vmax / v; }
    guia.x += guia.vx * h; guia.y += guia.vy * h;
    // siempre dentro de la pantalla
    const m = r + 6, y0 = sy + Math.max(m, G.vh * 0.07), y1 = sy + G.vh - Math.max(m, G.vh * 0.08);
    if (guia.y < y0) { guia.y = y0; guia.vy = Math.max(guia.vy, velScroll); }
    if (guia.y > y1) { guia.y = y1; guia.vy = Math.min(guia.vy, velScroll); }
    guia.x = clamp(guia.x, Math.max(m, G.L + 0.05 * G.W), Math.min(G.vw - m, G.L + 0.95 * G.W));
    // si un texto le queda debajo (por el scroll), se aparta de lado, suave
    for (const R of RECTS) {
      if (guia.x + r > R.x0 && guia.x - r < R.x1 && guia.y + r > R.y0 && guia.y - r < R.y1) {
        const izq = guia.x + r - R.x0, der = R.x1 - (guia.x - r);
        const puedeIzq = R.x0 - r > G.L + 0.04 * G.W, puedeDer = R.x1 + r < G.L + 0.96 * G.W;
        const d = (izq < der && puedeIzq) || !puedeDer ? -izq : der;
        guia.x += d * Math.min(1, 0.45 * dt / 16.7); guia.vx += d * 2;
      }
    }
    // rumbo: se ladea hacia donde va, sin ponerse nunca de cabeza; quieta, un vaivén suave
    const vel = Math.hypot(guia.vx, guia.vy);
    const w = sstep(25, 160, vel);
    const objAng = w * clamp(guia.vx / (Math.abs(guia.vy) + 140) * 62, -60, 60) + (1 - w) * 7 * Math.sin(reloj / 2100);
    guia.ang += (objAng - guia.ang) * (1 - Math.exp(-h * 6));
    // aleteo: rápido al volar, lento y con pausas al posarse
    const f = lerp(0.5, 4.4, sstep(20, 240, vel));
    guia.fase += 2 * Math.PI * f * h;
    guia.vel = vel;
    // estela corta
    if (vel > 70 && !QUIETO) { guia.acum = (guia.acum || 0) + dt; while (guia.acum > 34) { guia.acum -= 34; chispa(guia.x + (azar() - 0.5) * r * 0.6, guia.y + r * 0.25, 1, 420 + azar() * 220, 1.4 + azar() * 2.2); } }
    // tocada: un rizo rápido alrededor de donde estaba, con estela
    const rq = (reloj - revolotea) / 1400;
    if (rq > 0 && rq < 1) {
      const a = rq * Math.PI * 2, R0 = r * 1.6 * Math.sin(Math.PI * rq);
      guia.x += Math.cos(a) * R0 * 0.12; guia.y += Math.sin(a * 2) * R0 * 0.08; guia.vel = Math.max(guia.vel, 300);
      if (!QUIETO && azar() < 0.8) chispa(guia.x + (azar() - 0.5) * r, guia.y + (azar() - 0.5) * r, 0, 500 + azar() * 500, 2 + azar() * 3);
    }
    // al final se va hacia el castillo, más pequeña
    const fin = PERCAS[PERCAS.length - 1];
    guia.esc = 1 - 0.4 * sstep(fin.ancla - G.vh * 0.5, fin.ancla, sy);
  }
  function pintarGuia(sy) {
    if (!guia.lista || !guia.el) return;
    const sx = guia.x, sy2 = guia.y - sy;
    const vuelo = sstep(25, 140, guia.vel || 0);
    const s1_ = Math.sin(guia.fase + 0.45 * Math.sin(guia.fase));
    const pausa = 0.35 + 0.65 * sstep(-0.3, 0.6, Math.sin(reloj / 2600 * 2 * Math.PI));
    const ala = QUIETO ? 22 : lerp(18 + 44 * (0.5 + 0.5 * s1_) * pausa, 14 + 60 * (0.5 + 0.5 * s1_), vuelo);
    const b = guia.base, s = guia.s * guia.esc;
    guia.el.style.transform = `translate3d(${(sx - b / 2).toFixed(2)}px,${(sy2 - b / 2 - (QUIETO ? 0 : 3 * vuelo * s1_)).toFixed(2)}px,0) rotate(${guia.ang.toFixed(2)}deg) scale(${s.toFixed(4)})`;
    guia.el.style.opacity = 1; guia.el.style.visibility = 'visible';
    guia.izq.style.transform = `rotateY(${ala.toFixed(1)}deg)`; guia.der.style.transform = `rotateY(${(-ala).toFixed(1)}deg)`;
    const gt = document.getElementById('guiaToque');
    if (gt) { gt.style.display = libre ? 'block' : 'none'; gt.style.transform = `translate3d(${sx.toFixed(1)}px,${sy2.toFixed(1)}px,0)`; }
  }

  // ---------- el play dibujado en el arco = el botón de música del sitio (#musica): mismo toque y mismo estado ----------
  (function () {
    const mb = document.getElementById('musica'), pb = document.querySelector('.play');
    if (!mb || !pb) return;
    const pintar = () => { pb.classList.toggle('sonando', mb.classList.contains('sonando')); pb.classList.toggle('espera', mb.classList.contains('espera')); };
    new MutationObserver(pintar).observe(mb, { attributes: true, attributeFilter: ['class'] });
    pb.addEventListener('click', () => mb.click());
    pintar();
  })();

  // ---------- destellos (un solo canvas fijo) ----------
  const CH = [];   // chispas: x, y (documento), nace, vida, tam, rot, oro
  function chispa(x, y, tipo, vida, tam) { if (CH.length > 160) return; CH.push({ x, y, nace: reloj, vida, tam, rot: azar() * 0.6 - 0.3, oro: azar() < 0.78, tipo }); }
  function libreDeTexto(x, y, m) { for (const R of RECTS) if (x > R.x0 - m && x < R.x1 + m && y > R.y0 - m && y < R.y1 + m) return false; return true; }
  let acumBrillo = 0;
  function pasoBrillos(dt, sy, dScroll) {
    if (QUIETO) return;
    // más destellos cuanto más rápido se baja
    acumBrillo += Math.min(Math.abs(dScroll), 160) * 0.05;
    while (acumBrillo >= 1) {
      acumBrillo -= 1;
      for (let i = 0; i < 4; i++) {
        const x = G.L + (0.05 + 0.9 * azar()) * G.W, y = sy + (0.14 + 0.72 * azar()) * G.vh;
        if (libreDeTexto(x, y, 12)) { chispa(x, y, 0, 700 + azar() * 900, 2.4 + azar() * 4.6); break; }
      }
    }
    for (let i = CH.length - 1; i >= 0; i--) if (reloj - CH[i].nace > CH[i].vida) CH.splice(i, 1);
    // estela del dedo: caen un poco y se apagan
    const s = dt / 1000;
    for (const p of EST) { if (p.vida <= 0) continue; p.vida -= dt; p.vy += 45 * s; p.x += p.vx * s; p.y += p.vy * s; }
  }
  // ---------- estela del dedo: brillitos que siguen el dedo (o el mouse) cuando se mueve la invitación ----------
  // Como el «polvo de hadas» de Bosque Encantado: van en coordenadas de PANTALLA, así queda el rastro por donde pasó el dedo.
  const EST = []; let iEst = 0, ePx = -1, ePy = -1, eT = -1e9;
  for (let i = 0; i < 90; i++) EST.push({ vida: 0, dur: 1 });
  function emitirEstela(x, y) {
    const p = EST[iEst]; iEst = (iEst + 1) % EST.length;
    p.dur = p.vida = 850 + azar() * 650; p.x = x + (azar() - 0.5) * 10; p.y = y + (azar() - 0.5) * 10;
    p.vx = (azar() - 0.5) * 40; p.vy = -28 + azar() * 36; p.tam = 6 + azar() * 7; p.rot = azar() * 0.6 - 0.3;
    const u = azar(); p.spr = u < 0.28 ? 'blanco' : u < 0.46 ? 'oro' : u < 0.9 ? 'mota' : 'halo';
    if (p.spr === 'halo') p.tam = 12 + azar() * 9;   // de vez en cuando un destello de luz más grande
  }
  function moverEstela(x, y) {
    if (QUIETO || GRABAR || !libre) return;
    if (reloj - eT > 250 || ePx < 0) { ePx = x; ePy = y; eT = reloj; return; }
    eT = reloj;
    const dx = x - ePx, dy = y - ePy, dist = Math.hypot(dx, dy);
    if (dist < 6) return;
    const n = Math.min(6, Math.max(1, Math.round(dist / 6)));
    for (let j = 1; j <= n; j++) emitirEstela(ePx + dx * j / n, ePy + dy * j / n);
    ePx = x; ePy = y;
  }
  const soltarEstela = () => { ePx = -1; };
  addEventListener('touchstart', soltarEstela, { passive: true });
  addEventListener('pointerdown', soltarEstela, { passive: true });
  addEventListener('touchmove', e => { const t = e.touches && e.touches[0]; if (t) moverEstela(t.clientX, t.clientY); }, { passive: true });
  addEventListener('pointermove', e => moverEstela(e.clientX, e.clientY), { passive: true });
  let spr = {};
  function sprites() {
    const hacer = (col, n = 64) => {
      const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), m = n / 2, q = n * 0.055;
      const g = x.createRadialGradient(m, m, 0, m, m, m * 0.55); g.addColorStop(0, `rgba(${col},.5)`); g.addColorStop(1, `rgba(${col},0)`); x.fillStyle = g; x.fillRect(0, 0, n, n);
      x.beginPath(); x.moveTo(m, 1); x.quadraticCurveTo(m + q, m - q, n - 1, m); x.quadraticCurveTo(m + q, m + q, m, n - 1); x.quadraticCurveTo(m - q, m + q, 1, m); x.quadraticCurveTo(m - q, m - q, m, 1);
      const g2 = x.createRadialGradient(m, m, 0, m, m, m); g2.addColorStop(0, '#ffffff'); g2.addColorStop(0.3, `rgba(${col},1)`); g2.addColorStop(1, `rgba(${col},.9)`); x.fillStyle = g2; x.fill();
      return c;
    };
    spr.oro = hacer('246,214,140'); spr.blanco = hacer('236,242,255');
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,248,225,1)'); g.addColorStop(0.3, 'rgba(255,226,160,.6)'); g.addColorStop(1, 'rgba(240,190,90,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); spr.punto = c;
    // mota nítida de la estela del dedo: centro blanco, anillo dorado y halo corto
    const cm = document.createElement('canvas'); cm.width = cm.height = 32; const xm = cm.getContext('2d'); const gm = xm.createRadialGradient(16, 16, 0, 16, 16, 16);
    gm.addColorStop(0, 'rgba(255,255,255,1)'); gm.addColorStop(0.22, 'rgba(250,224,150,.95)'); gm.addColorStop(0.5, 'rgba(240,200,110,.3)'); gm.addColorStop(1, 'rgba(240,190,90,0)'); xm.fillStyle = gm; xm.fillRect(0, 0, 32, 32); spr.mota = cm;
  }
  // estrellas que parpadean a los lados del claro
  const ESTRELLAS = [];
  function estrellas() { const r = rng(404); for (let i = 0; i < 46; i++) ESTRELLAS.push({ fx: r() < 0.5 ? 0.03 + r() * 0.11 : 0.86 + r() * 0.11, fy: r(), per: 1800 + r() * 2600, ph: r() * 6.28, tam: 1.2 + r() * 1.8 }); }
  function pintarBrillos(sy) {
    const x = cx, d = G.dpr;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
    if (QUIETO) return;
    x.globalCompositeOperation = 'lighter';
    // estrellas (en el documento, solo las que se ven)
    const altoDoc = G.alto || 4000;
    for (const e of ESTRELLAS) {
      const y = e.fy * altoDoc - sy; if (y < -10 || y > G.vh + 10) continue;
      const a = 0.18 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(reloj / e.per * 6.283 + e.ph), 3);
      const r = e.tam * d * 2; x.globalAlpha = a; x.drawImage(spr.punto, (G.L + e.fx * G.W) * d - r, y * d - r, 2 * r, 2 * r);
    }
    for (const c of CH) {
      const k = (reloj - c.nace) / c.vida; if (k < 0 || k > 1) continue;
      const a = k < 0.25 ? Math.sin(k / 0.25 * 1.5708) : Math.cos((k - 0.25) / 0.75 * 1.5708);
      const y = c.y - sy - (c.tipo === 1 ? -14 : 12) * (reloj - c.nace) / 1000;
      if (c.tipo === 1) { const r = c.tam * d * (0.7 + 0.3 * (1 - k)); x.globalAlpha = clamp(a * 0.9); x.drawImage(spr.punto, c.x * d - r, y * d - r, 2 * r, 2 * r); continue; }
      const r = c.tam * d * (0.75 + 0.25 * Math.sin(k * 3.14));
      x.globalAlpha = clamp(a);
      x.save(); x.translate(c.x * d, y * d); x.rotate(c.rot + k * 0.4); x.drawImage(c.oro ? spr.oro : spr.blanco, -r, -r, 2 * r, 2 * r); x.restore();
    }
    x.globalCompositeOperation = 'source-over';   // la estela se ve también sobre las tarjetas claras (sumando luz, sobre el crema desaparecía)
    for (const p of EST) {
      if (p.vida <= 0) continue;
      const k = 1 - p.vida / p.dur, t = p.tam * (1 - k * 0.6) * d;
      x.globalAlpha = clamp((1 - k * k) * 0.95);
      if (p.spr === 'mota') { const r = t * 0.6; x.drawImage(spr.mota, p.x * d - r, p.y * d - r, 2 * r, 2 * r); continue; }
      if (p.spr === 'halo') { const r = t * 1.2; x.globalAlpha *= 0.8; x.globalCompositeOperation = 'lighter'; x.drawImage(spr.punto, p.x * d - r, p.y * d - r, 2 * r, 2 * r); x.globalCompositeOperation = 'source-over'; continue; }
      const r = t * 0.8;
      x.save(); x.translate(p.x * d, p.y * d); x.rotate(p.rot + k * 0.4); x.drawImage(spr[p.spr], -r, -r, 2 * r, 2 * r); x.restore();
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }

  // ---------- detalles vivos, sobres, niebla, cuenta ----------
  const enPantalla = (S, sy, m = 0) => S.top < sy + G.vh + m && S.top + S.alto > sy - m;
  function pintarVivos(sy) {
    for (const L of LUCES) {
      if (!enPantalla(L.sec, sy, 100)) continue;
      const t = reloj / 1000;
      let a;
      if (L.tipo === 'farol') a = 0.55 + 0.25 * Math.sin(t * 7.1 + L.k * 1.7) * Math.sin(t * 2.3 + L.k) + 0.12 * Math.sin(t * 13 + L.k * 3);   // faroles que titilan
      else if (L.tipo === 'azul') a = 0.35 + 0.3 * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI / 3.2));                                              // el palacio late de luz
      else a = 0.25 + 0.4 * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI / 2.4));                                                                      // el sello del sobre late
      L.el.style.opacity = clamp(a).toFixed(3);
    }
  }
  const SOBRES = [];
  function prepararSobres() {
    if (!sobresSec) return;
    const r = rng(5150), S = sobresSec;
    const lugares = [[0.13, 0], [0.34, 0], [0.62, 0], [0.86, 0], [0.18, 1], [0.84, 1]];   // [x, delante] (dentro de la columna)
    lugares.forEach(([x, del], k) => {
      const it = S.lista[k % S.lista.length]; if (!it) return;
      const im = el('img', '', del ? S.delante : S.atras); im.alt = ''; im.decoding = 'async'; im.style.opacity = 0; diferir(im, it[0], S);
      const o = { el: im, p: { w: it[1] }, x, per: 7600 + r() * 3600, ph: r(), giro0: (r() - 0.5) * 40, giro: 18 + r() * 24, osc: 0.02 + r() * 0.03, del, gira: -1e9 };
      im.addEventListener('pointerdown', ev => { ev.preventDefault(); o.gira = reloj; const b = im.getBoundingClientRect(); for (let i = 0; i < 10; i++) chispa(b.left + b.width / 2 + (azar() - 0.5) * b.width, b.top + window.scrollY + b.height / 2 + (azar() - 0.5) * b.height, 0, 500 + azar() * 500, 2 + azar() * 3.5); if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) {} });
      SOBRES.push(o);
    });
  }
  function pintarSobres(sy) {
    const S = sobresSec; if (!S || QUIETO) { SOBRES.forEach(o => o.el.style.opacity = QUIETO ? 1 : 0); return; }
    const visto = enPantalla(S, sy, 200);
    if (!visto) return;
    for (const o of SOBRES) {
      const q = ((reloj / o.per) + o.ph) % 1;
      const y = lerp(0.04, 0.93, q);                 // caen SOLO dentro de su sección: no pasan sobre recuerdos ni sobre el título de vestimenta
      const x = o.x + o.osc * Math.sin(q * 6.283 * 1.3 + o.ph * 6);
      const w = o.p.w * S.hW * (o.del ? 0.85 : 1);
      const gq = clamp((reloj - o.gira) / 900);
      const giro = o.giro0 + o.giro * Math.sin(q * 6.283 + o.ph * 4) + (gq > 0 && gq < 1 ? 360 * eOC(gq) : 0);
      const a = sstep(0, 0.16, q) * (1 - sstep(0.8, 1, q)) * (o.del ? 0.92 : 1);   // aparecen y se apagan suave dentro de la sección
      o.el.style.width = w + 'px';
      const brilla = gq > 0 && gq < 1 ? 1 + 0.18 * Math.sin(Math.PI * gq) : 1;
      o.el.style.transform = `translate3d(${(x * S.hW - w / 2).toFixed(1)}px,${(y * S.hH).toFixed(1)}px,0) rotate(${giro.toFixed(1)}deg) scale(${brilla.toFixed(3)})`;
      o.el.style.opacity = a.toFixed(3);
    }
  }
  function pintarNiebla(sy) {
    for (const n of NUBES) {
      const yy = n.y - n.size / 2 + (sy + G.vh / 2 - n.y) * n.vel;
      const fuera = yy > sy + G.vh + 50 || yy + n.size < sy - 50;
      if (fuera) { if (n.vis !== false) { n.el.style.display = 'none'; n.vis = false; } continue; }
      if (n.vis !== true) { n.el.style.display = ''; n.vis = true; }
      const xx = n.x * G.W - n.size / 2 + 12 * Math.sin(reloj / 5200 + n.ph);
      const k = n.size / G.nb, c = (n.size - G.nb) / 2;
      n.el.style.transform = `translate3d(${(xx + c).toFixed(1)}px,${(yy + c).toFixed(1)}px,0) rotate(${(n.giro + reloj / 900).toFixed(1)}deg) scale(${k.toFixed(3)})`;
      n.el.style.opacity = n.a;
    }
  }
  let cvB = null, cxB = null, tileImg = null, fondoHecho = -1;
  function pintarFondo(sy) {
    // el bosque del medio va más lento que el contenido (profundidad)
    if (LARGA) { tira.style.transform = 'none'; return; }
    if (!cvB || !tileImg || !(tileImg.complete && tileImg.naturalWidth)) return;
    const des = (sy * 0.62) % G.tile, clave = Math.round(des * 4) + G.vw * 1e4 + cvB.height * 1e8;
    if (clave === fondoHecho) return; fondoHecho = clave;
    const d = cvB.width / G.W, alto = cvB.height / d;
    for (let y = -des; y < alto; y += G.tile) cxB.drawImage(tileImg, 0, Math.round(y * d), cvB.width, Math.ceil(G.tile * d) + 1);
  }

  // ---------- un paso del mundo ----------
  function paso(dt) {
    const sy = window.scrollY;
    const ds = sy - ultimoScroll; ultimoScroll = sy;
    velScroll = lerp(velScroll, ds / Math.max(dt / 1000, 1e-3), 0.25);
    reloj += dt;
    cargarCerca(sy);
    revisarApariciones(sy);
    pasoGuia(dt, sy);
    pasoBrillos(dt, sy, ds);
  }
  function pintar() {
    const sy = window.scrollY;
    pintarFondo(sy); pintarApariciones(); pintarGuia(sy); pintarBrillos(sy); pintarVivos(sy); pintarSobres(sy); pintarNiebla(sy);
  }

  // ---------- con la entrada ----------
  window.TARJETA_ENTRADA = {
    cuadro(e) {
      if (!caja1) return;
      caja1.style.transform = `translateX(-50%) scale(${e.escala.toFixed(4)})`;
      fondo1.style.transform = `scale(${e.escala.toFixed(4)})`;
      desliza.style.opacity = e.desliza.toFixed(3);
      if (e.libre && !libre) { libre = true; abrirPagina(); }
    },
    guia(g) { recibirGuia(g); },
  };

  function abrirPagina() {
    window.__iyLibre = true;
    if (typeof window.__iyFinApertura === 'function') { try { window.__iyFinApertura(); } catch (e) {} }
    document.body.classList.remove('cerrado');
  }
  // ---------- juegos con el dedo ----------
  function juegos() {
    // (a) el sobre de confirmar: se abre, asoma la tarjetita y lleva a confirmar (el botón de texto hace lo mismo sin el juego)
    const sb = document.getElementById('sobreConfirmar'), rsvp = document.getElementById('rsvp');
    if (sb && rsvp) sb.addEventListener('click', () => {
      const sec = document.getElementById('confirmar'); if (!sec || sec.classList.contains('sobre-abierto')) { if (rsvp) rsvp.click(); return; }
      sec.classList.add('sobre-abierto');
      const b = sb.getBoundingClientRect();
      for (let i = 0; i < 22; i++) chispa(b.left + b.width * (0.2 + 0.6 * azar()), b.top + window.scrollY + b.height * (0.2 + 0.5 * azar()), 0, 600 + azar() * 700, 2.4 + azar() * 4);
      if (navigator.vibrate) try { navigator.vibrate(14); } catch (e) {}
      setTimeout(() => rsvp.click(), 950);
    });
    // (b) la mariposa guía: al tocarla revolotea y suelta una estela de destellos
    const gt = document.getElementById('guiaToque');
    if (gt) gt.addEventListener('pointerdown', ev => { ev.preventDefault(); revolotea = reloj; if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) {} });
  }
  let revolotea = -1e9;
  // ---------- carga ----------
  async function cargar() {
    descubrir(); prepararSobres(); estrellas(); sprites(); juegos();
    if (document.fonts && document.fonts.ready) { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 3000))]); }
    // las imágenes de la portada antes de medir
    await Promise.all([...s1.querySelectorAll('img')].map(i => i.decode ? i.decode().catch(() => 0) : 0));
    medir(true);
    if (!CON_ENTRADA) { crearGuia(); abrirPagina(); }
    if (QUIETO) { REVS.forEach(e => e.classList.add('visto')); }
    pintar();
    addEventListener('resize', () => { if (medir()) pintar(); });
    if (!GRABAR) { let prev = performance.now(); const bucle = now => { const dt = Math.min(now - prev, 50); prev = now; paso(dt); pintar(); requestAnimationFrame(bucle); }; requestAnimationFrame(bucle); }
    return true;
  }
  const lista = cargar();
  lista.catch(e => console.error(e));
  // para grabar y revisar: reloj propio, pasos fijos
  window.TARJETA = {
    lista,
    get alto() { return document.documentElement.scrollHeight; },
    get percas() { return PERCAS.map(p => ({ id: p.S.id, ancla: Math.round(p.ancla), y: Math.round(p.y) })); },
    irA(y) { window.scrollTo(0, Math.round(y)); return window.scrollY; },
    tiempo(ms) {
      if (!guia.lista && libre && !CON_ENTRADA) crearGuia();
      while (reloj < ms - 0.01) paso(Math.min(1000 / 60, ms - reloj));
      pintar();
      return reloj;
    },
    medir() { medir(true); },
    // ¿la mariposa guía tapa algún texto ahora? (para la prueba de la grabación)
    tapa() { if (!guia.lista || !guia.el) return false; const r = guia.base * guia.s * guia.esc * 0.36; for (const R of RECTS) if (guia.x + r > R.x0 && guia.x - r < R.x1 && guia.y + r > R.y0 && guia.y - r < R.y1) return true; return false; },
    todoVisible() { DIF.splice(0).forEach(d => { d.im.src = d.src; }); REVS.forEach(e => { if (e._tv == null) e._tv = reloj - 5000; }); TITULOS.forEach(t => { t._barrido = true; }); pintar(); },
  };
})();
