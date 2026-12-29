/* Entrada de la invitación «Bosque de Invierno»: sobre apagado → la luz lo dibuja → toque → solapa, humo azul,
   mariposas doradas → portada. UN solo módulo, sin dependencias.
   Todo lo que se ve sale de un tiempo t (ms): render(t) es una función pura de t y del momento del toque.
   API: window.ENTRADA = { lista, seek(ms) (promesa), play(), tocar(), DUR_INTRO, DUR_APERTURA, TOQUE_GRABAR, modo, VDUR }
   Al tocar se reproduce el video de la apertura ; al final, fundido a la portada con humo y 3 mariposas por código.
   Si el video no llega a «playing» en 2,5 s, la apertura entera se hace por código (respaldo).
   ?grabar=1 → no arranca sola; el toque queda fijo en TOQUE_GRABAR y solo responde a seek(ms). */
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  const PIEZAS = (Q.get('piezas') || window.PIEZAS || 'assets/').replace(/\/?$/, '/');
  const DER = (window.DERIVADOS || 'derivados/').replace(/\/?$/, '/');
  const ARCH = window.ENTRADA_ARCHIVOS || {};
  const A = (base, n) => ARCH[n] || base + n;
  const GRABAR = Q.get('grabar') === '1';
  const BLANCA = (Q.get('mariposa') || window.MARIPOSA || 'dorada') === 'blanca';
  // ?relleno=1 → solo para fabricar el video de relleno: apertura por código desde t=0, sin portada y con el humo tapando todo al final
  const RELLENO = Q.get('relleno') === '1';
  const GRABAR2 = GRABAR || RELLENO;
  const DEDO = (GRABAR || Q.get('dedo') === '1') && !RELLENO;
  // video de la apertura . ?video=0 o ?modo=codigo → apertura por código (el respaldo)
  const VIDEO = RELLENO || Q.get('modo') === 'codigo' || Q.get('video') === '0' ? '' : (Q.get('video') || (window.VIDEO !== undefined ? window.VIDEO : PIEZAS + 'apertura.mp4'));
  // TARJETA: el velo se abre sobre la PÁGINA viva (no sobre portada.webp); la página manda la portada, «DESLIZA» y el scroll
  const SOBRE_PAGINA = !!window.ENTRADA_SOBRE_PAGINA;
  // con los dos videos, lo que solo sirve al respaldo por código se baja únicamente si el respaldo entra
  const DIFERIDAS = ['apagado', 'abierto', 'solapa', 'cuerpo', 'sello', 'etiqueta', 'lados', 'humo'];
  let respaldoSrc = null, respaldoPedido = false;
  const gancho = (k, v) => { const g = window.TARJETA_ENTRADA; if (g && g[k]) try { g[k](v); } catch (e) { console.error(e); } };
  let guiaEntregada = false, thActual = -1e9;
  const DUR_INTRO = 3600, DUR_APERTURA_COD = 6500, TOQUE_GRABAR = RELLENO ? 0 : 4600, CAMBIO = RELLENO ? 1e9 : 2400;
  // velo del cierre: entra 1,2 s antes del final del video y tapa todo 0,3 s antes del final (el humo del video no llega al 100 %)
  const VELO_ENTRA = 1200, VELO_LLENO = 300;
  // intro de luz en VIDEO . ?intro=codigo o ?modo=codigo → intro por código (el respaldo)
  const INTRO_VIDEO = RELLENO || Q.get('intro') === 'codigo' || Q.get('modo') === 'codigo' ? '' : (Q.get('intro') || window.INTRO_VIDEO || '');
  const INTRO_INI = 400, FUNDE_REPOSO = 250;
  const DIFERIR = !!VIDEO && !!INTRO_VIDEO;
  const RES_W = 720, RES_H = 1280, MW = 360, MH = 640;

  // ---------- utilidades ----------
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, p) => a + (b - a) * p;
  const sstep = (a, b, x) => { const p = clamp((x - a) / (b - a)); return p * p * (3 - 2 * p); };
  const eIO = p => 0.5 - 0.5 * Math.cos(Math.PI * clamp(p));
  const eOC = p => 1 - Math.pow(1 - clamp(p), 3);
  const eOQ = p => 1 - Math.pow(1 - clamp(p), 4);
  const eIQ = p => { p = clamp(p); return p * p; };
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a, b) { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  const bez = (a, b, c, d, u) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
  const el = (tag, cls, padre) => { const e = document.createElement(tag); if (cls) e.className = cls; if (padre) padre.appendChild(e); return e; };
  const cargarImg = src => new Promise((ok, mal) => { const i = new Image(); i.decoding = 'async'; i.onload = () => (i.decode ? i.decode().catch(() => 0) : Promise.resolve()).then(() => ok(i)); i.onerror = () => mal(new Error('no carga ' + src)); i.src = src; });

  // ---------- DOM ----------
  const raiz = document.getElementById('entrada');
  const lados = el('img', 'lados', raiz);
  const caja = el('div', 'caja', raiz);
  const imPortada = el('img', 'capa portada', caja);
  const imAbierto = el('img', 'capa abierto', caja);
  const luzMarco = el('div', 'capa luzmarco', caja);   // recorta la luz a la abertura (encima del filo)
  const luzInt = el('div', 'luzint', luzMarco);
  const imCuerpo = el('img', 'capa cuerpo', caja);
  const imSolapa = el('img', 'capa solapa', caja);
  const imSello = el('img', 'sello', caja);
  const imEtiqueta = el('img', 'etiqueta', caja);
  const vid = el('video', 'capa video', caja);
  const vidIntro = el('video', 'capa vintro', caja);
  [vidIntro].forEach(v => { v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.preload = 'auto'; v.disablePictureInPicture = true; });
  vid.muted = true; vid.defaultMuted = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.setAttribute('muted', ''); vid.preload = 'auto'; vid.disablePictureInPicture = true;
  const cvLuz = el('canvas', 'luz', caja);
  const zona = el('div', 'zona', caja);
  const velo = el('div', 'capas-esc velo', raiz);   // fondo del color medio del humo del video (debajo de las nubes)
  const humoAtras = el('div', 'capas-esc', raiz);
  const cvFx = el('canvas', 'fx', raiz);
  const capaMp = el('div', 'capas-esc', raiz);
  const humoDelante = el('div', 'capas-esc', raiz);
  const desliza = el('div', 'desliza', raiz);
  desliza.innerHTML = '<svg viewBox="0 0 22 14"><path d="M2 12 L11 3 L20 12" fill="none" stroke="#fff6dc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>DESLIZA';
  const flecha = desliza.firstChild;
  const dedo = el('div', 'dedo', raiz), onda = el('div', 'onda', raiz);
  [imPortada, imAbierto, imCuerpo, imSolapa, imSello, imEtiqueta, luzMarco, vid, vidIntro].forEach(e => { e.style.visibility = 'hidden'; });
  imPortada.alt = ''; imSello.alt = ''; imEtiqueta.alt = '';

  // ---------- estado ----------
  let M = null;                 // medidas.json
  let IMG = {};                 // imágenes (se piden por etapas)
  // ---- carga por etapas: nada espera lo que todavía no se ve ----
  const URLS = {};
  const marcas = {};            // tiempos (performance.now) de cada etapa, para medir
  const marca = k => { if (marcas[k] == null) marcas[k] = Math.round(performance.now()); };
  const listo = k => { const i = IMG[k]; return !!(i && i.complete && i.naturalWidth > 0); };
  function pedir(k, prioridad) {
    if (!URLS[k]) return Promise.resolve(null);
    if (!IMG[k]) {
      const i = new Image(); i.decoding = 'async'; if (prioridad) try { i.fetchPriority = prioridad; } catch (e) {}
      i._p = new Promise(ok => { i.onload = () => (i.decode ? i.decode().catch(() => 0) : Promise.resolve()).then(() => ok(i)); i.onerror = () => ok(null); });
      i.src = URLS[k]; IMG[k] = i;
    }
    return IMG[k]._p;
  }
  const GRUPOS = {
    reposo: ['reposo', 'orden', 'zonas'],
    cierre: ['izq', 'der', 'humoC1', 'humoC2', 'humoC3', 'humoC4', 'humoC5', 'humoC6', 'humoC7', 'humoC8'],
    introCod: ['apagado', 'encendido', 'orden', 'zonas'],
    aperturaCod: ['encendido', 'abierto', 'cuerpo', 'solapa', 'sello', 'etiqueta', 'izq', 'der', 'humo1', 'humo2', 'humo3', 'humo4', 'humo5', 'humo6', 'humo7', 'humo8'],
  };
  const pedirGrupo = (g, pr) => Promise.all(GRUPOS[g].map(k => pedir(k, pr)));
  const grupoListo = g => GRUPOS[g].every(listo);
  let cargaCierre = false;
  function etapa(nombre) { try { window.dispatchEvent(new CustomEvent('entrada:etapa', { detail: nombre })); } catch (e) {} }
  function pedirCierre() {
    if (cargaCierre) return; cargaCierre = true;
    if (!VIDEO) pedirGrupo('cierre', 'low');   // sin video, el cierre por código las necesita ya
    MPS.concat(MPS_C).forEach(m => { if (!m.izq.getAttribute('src')) { m.izq.src = URLS.izq; m.der.src = URLS.der; } });
    // el video de la apertura empieza a bajarse ahora, con la intro ya en marcha
    ponerFuente();
    etapa('cierre');
  }
  let G = { vw: 0, vh: 0, W: 0, H: 0, L: 0, T: 0, dpr: 1 };
  let toque = GRABAR2 ? TOQUE_GRABAR : null;
  // modo de la apertura: 'video'  o 'codigo' (respaldo). VDUR = duración del video en ms
  let modo = VIDEO ? 'video' : 'codigo', VDUR = 0, vidError = !VIDEO, vidSonando = false, vigia = 0;
  let introModo = INTRO_VIDEO ? 'video' : 'codigo', IDUR = 3200, introSonando = false, introPedido = false, introAcabo = false, vigiaIntro = 0;
  let tAhora = 0, corriendo = false, t0 = 0;
  // luz
  let ctxL, cw = 0, ch = 0, cvMask, ctxMask, imMask, m32, cvFront, ctxFront, imFront, f32, cvRev, ctxRev, cvBloom, ctxBloom;
  let O, Wt, Ws, Zn, ACT, FILO_I, FILO_S;
  let ctxF, spr, sprGrande;
  const NUBES = [], MPS = [];
  let sello = null;             // geometría del sello en fracciones

  // ---------- geometría ----------
  function medir() {
    if (liberado) return false;
    const vw = raiz.clientWidth || innerWidth, vh = raiz.clientHeight || innerHeight;
    const H = vh, W = H * 9 / 16;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (vw === G.vw && vh === G.vh && dpr === G.dpr) return false;
    G = { vw, vh, W, H, L: (vw - W) / 2, T: 0, dpr };
    Object.assign(caja.style, { width: W + 'px', height: H + 'px', left: G.L + 'px', perspective: (2.1 * H) + 'px', perspectiveOrigin: '50% 50%' });
    // canvas de luz: resolución de la caja, tope 720 de ancho
    const nw = Math.min(RES_W, Math.round(W * dpr)), nh = Math.round(nw * 16 / 9);
    if (nw !== cw) { cw = nw; ch = nh; cvLuz.width = cw; cvLuz.height = ch; if (cvRev) { cvRev.width = cw; cvRev.height = ch; } }
    cvFx.width = Math.round(vw * dpr); cvFx.height = Math.round(vh * dpr);
    // humo y mariposas: tamaño base en px
    G.nb = Math.min(W, 512 / Math.max(1, window.devicePixelRatio || 1));   // lado de cada nube en px de CSS = 512 px reales (su resolución)
    NUBES.forEach(n => { n.el.style.width = n.el.style.height = G.nb + 'px'; });
    MPS.concat(MPS_C).forEach(m => { m.el.style.width = m.el.style.height = (0.3 * W) + 'px'; m.el.style.perspective = (0.3 * W * 2.6) + 'px'; });
    // pantallas anchas: el video es una caja 9:16; sus lados se difuminan hacia la franja para que no se vea un recuadro
    const ancha = vw > W + 2;
    vid.style.webkitMaskImage = vid.style.maskImage = ancha ? 'linear-gradient(90deg, transparent 0, #000 7%, #000 93%, transparent 100%)' : '';
    desliza.style.fontSize = Math.max(11, Math.min(15, H * 0.016)) + 'px';
    return true;
  }
  const PX = fx => G.L + fx * G.W, PY = fy => G.T + fy * G.H - (SOBRE_PAGINA ? (window.scrollY || 0) : 0);

  // ---------- carga ----------
  async function cargar() {
    Object.assign(URLS, { encendido: A(PIEZAS, 'sobre-encendido.webp'), apagado: A(PIEZAS, 'sobre-apagado.webp'), abierto: A(PIEZAS, 'sobre-abierto.webp'),
      izq: A(PIEZAS, BLANCA ? 'ala-izq-blanca.webp' : 'ala-izq.webp'), der: A(PIEZAS, BLANCA ? 'ala-der-blanca.webp' : 'ala-der.webp'),
      solapa: A(DER, 'solapa.webp'), cuerpo: A(DER, 'cuerpo.webp'), sello: A(DER, 'sello.webp'), etiqueta: A(DER, 'etiqueta.webp'), lados: A(DER, 'lados.webp'),
      orden: A(DER, 'orden.png'), zonas: A(DER, 'zonas.png') });
    if (!SOBRE_PAGINA) URLS.portada = A(PIEZAS, 'portada.webp');
    for (let i = 1; i <= 8; i++) { URLS['humo' + i] = A(PIEZAS, 'humo-' + i + '.webp'); URLS['humoC' + i] = A(DER, 'humo-cierre-' + i + '.webp'); }
    if (!VIDEO) GRUPOS.cierre = ['izq', 'der', 'humo1', 'humo2', 'humo3', 'humo4', 'humo5', 'humo6', 'humo7', 'humo8'];
    if (VIDEO && window.VIDEO_POSTER) URLS.reposo = window.VIDEO_POSTER; else GRUPOS.reposo = ['encendido', 'orden', 'zonas'];
    M = window.ENTRADA_MEDIDAS || await fetch(DER + 'medidas.json').then(r => r.json());
    marca('medidas');
    if (!SOBRE_PAGINA) imPortada.src = URLS.portada;
    respaldoSrc = () => { imAbierto.src = URLS.abierto; imCuerpo.src = URLS.cuerpo; imSolapa.src = URLS.solapa; imSello.src = URLS.sello; imEtiqueta.src = URLS.etiqueta; if (!SOBRE_PAGINA) lados.src = URLS.lados; };
    const pon = (e, r) => Object.assign(e.style, { left: (r[0] / RES_W * 100) + '%', top: (r[1] / RES_H * 100) + '%', width: ((r[2] - r[0]) / RES_W * 100) + '%', height: ((r[3] - r[1]) / RES_H * 100) + '%' });
    pon(imSello, M.sello_recorte); pon(imEtiqueta, M.etiqueta_recorte);
    luzMarco.style.clipPath = 'polygon(' + M.solapa_poligono.map(([a, b]) => (a * 100).toFixed(2) + '% ' + (b * 100 + 0.4).toFixed(2) + '%').join(',') + ')';
    const sc = M.sello_centro, sr = M.sello_recorte, er = M.etiqueta_recorte, ar = M.argolla;
    imSello.style.transformOrigin = ((sc[0] - sr[0]) / (sr[2] - sr[0]) * 100) + '% ' + ((sc[1] - sr[1]) / (sr[3] - sr[1]) * 100) + '%';
    imEtiqueta.style.transformOrigin = ((ar[0] - er[0]) / (er[2] - er[0]) * 100) + '% ' + ((ar[1] - er[1]) / (er[3] - er[1]) * 100) + '%';
    const sb = M.sello_caja, eb = M.etiqueta_caja;
    sello = { x: sc[0] / RES_W, y: sc[1] / RES_H, r: (sb[2] - sb[0]) / 2 / RES_W, izq: sb[0] / RES_W };
    // zona de toque: sello + etiqueta, con margen
    Object.assign(zona.style, { left: ((Math.min(sb[0], eb[0]) - 20) / RES_W * 100) + '%', top: ((sb[1] - 20) / RES_H * 100) + '%',
      width: ((Math.max(sb[2], eb[2]) - Math.min(sb[0], eb[0]) + 40) / RES_W * 100) + '%', height: ((eb[3] - sb[1] + 40) / RES_H * 100) + '%' });
    if (M.humo_video) velo.style.background = `rgb(${M.humo_video.medio.join(',')})`;
    prepararLienzos();
    prepararFx();
    prepararHumo();
    prepararMariposas();
    medir();
    medirForzado();
    // los videos se preparan sin frenar el arranque; lo del reposo y el cierre se pide detrás
    const pv = prepararVideo(), pi = prepararIntro();
    const conLuz = pedirGrupo('reposo', 'low').then(() => { if (listo('orden') && listo('zonas') && !O) prepararLuz(); });
    if (introModo === 'codigo') { pedirGrupo('introCod', 'high').then(() => { if (!O && listo('orden')) prepararLuz(); }); }
    if (modo === 'codigo') pedirRespaldo();
    if (GRABAR) {
      // al grabar todo tiene que estar: es cuadro a cuadro
      pedirCierre(); if (modo === 'codigo' || introModo === 'codigo') pedirRespaldo();
      await Promise.all([pv, pi, conLuz, pedirGrupo('cierre'), (modo === 'codigo' || introModo === 'codigo') ? Promise.all([pedirGrupo('introCod'), pedirGrupo('aperturaCod')]) : 0]);
      if (!O) prepararLuz();
    }
  }
  // ---- video de la apertura: la fuente se pone cuando la intro ya corre (y según lo rápida que venga la red) ----
  let fuentePuesta = false, aperturaOk = false, listoCorrer = false;
  function velocidad() {
    // bytes por segundo de lo que ya bajó (imágenes y videos de la página), para elegir el video liviano en redes lentas
    try {
      // bytes bajados / tiempo de pared en que se estuvo bajando (los pedidos van en paralelo)
      const es = performance.getEntriesByType('resource').filter(e => e.transferSize > 2000 && e.responseEnd > 0).sort((a, b) => a.requestStart - b.requestStart);
      if (es.reduce((a, e) => a + e.transferSize, 0) < 60000) return null;
      let pared = 0, ini = -1, fin = -1;
      for (const e of es) { const a = e.requestStart || e.startTime, b = e.responseEnd; if (a > fin) { if (fin > ini) pared += fin - ini; ini = a; fin = b; } else fin = Math.max(fin, b); }
      if (fin > ini) pared += fin - ini;
      return pared > 0 ? es.reduce((a, e) => a + e.transferSize, 0) / pared * 1000 : null;
    } catch (e) { return null; }
  }
  function ponerFuente() {
    if (fuentePuesta || !VIDEO) return; fuentePuesta = true;
    const v = velocidad(), lite = window.VIDEO_LITE && !GRABAR && Q.get('video') == null && v != null && v < 360000;
    const webm = !lite && window.VIDEO_WEBM || '';
    const s1 = document.createElement('source'); s1.src = lite ? window.VIDEO_LITE : VIDEO; s1.type = 'video/mp4'; vid.appendChild(s1);
    if (webm) { const s2 = document.createElement('source'); s2.src = webm; s2.type = 'video/webm'; vid.appendChild(s2); }
    s1.addEventListener('error', () => { if (!webm) vidError = true; });
    marcas.video_liviano = lite ? 1 : 0; marcas.velocidad_kBs = v ? Math.round(v / 1024) : null;
    vid.preload = 'auto';
    vid.load();
  }
  async function prepararVideo() {
    if (!VIDEO) { modo = 'codigo'; return; }
    vid.poster = window.VIDEO_POSTER || A(PIEZAS, 'sobre-encendido.webp');
    vid.addEventListener('playing', () => {
      // no arranca a medias: si todavía no puede correr de corrido, se queda en su primer cuadro hasta que pueda (el sello late)
      if (!aperturaOk && !GRABAR2 && !listoCorrer && vid.readyState < 4) { try { vid.pause(); } catch (e) {} return; }
      aperturaOk = true; vidSonando = true; marca('abre'); if (vigia) { clearTimeout(vigia); vigia = 0; }
      pedirGrupo('cierre', 'low'); etapa('apertura');
    });
    vid.addEventListener('canplaythrough', () => { listoCorrer = true; if (toque != null && !aperturaOk && modo === 'video') { try { const pr = vid.play(); if (pr && pr.catch) pr.catch(() => 0); } catch (e) {} } });
    vid.addEventListener('error', () => { vidError = true; }, true);
    vid.addEventListener('loadedmetadata', () => { if (vid.duration && isFinite(vid.duration)) VDUR = vid.duration * 1000; });
    VDUR = +(window.VIDEO_MS || 6400);   // la duración conocida: no hace falta esperar al video para saberla
    if (GRABAR) {
      ponerFuente();
      await Promise.all([new Promise(ok => { if (vid.readyState >= 2) ok(); vid.addEventListener('loadeddata', ok, { once: true }); vid.addEventListener('error', ok, { once: true }); })]);
      if (vid.duration && isFinite(vid.duration)) VDUR = vid.duration * 1000;
      if (vidError) { modo = 'codigo'; pedirRespaldo(); }
    }
  }
  async function prepararIntro() {
    if (!INTRO_VIDEO) { introModo = 'codigo'; return; }
    vidIntro.poster = window.INTRO_POSTER || A(DER, 'intro-poster.webp');
    let err = false;
    // red lenta conocida (Chrome/Android la informan): la intro en su versión liviana
    let lenta = false; try { const c = navigator.connection; lenta = !!c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '') || (c.downlink && c.downlink < 2)); } catch (e) {}
    const s1 = document.createElement('source'); s1.src = lenta && window.INTRO_VIDEO_LITE && !GRABAR && Q.get('intro') == null ? window.INTRO_VIDEO_LITE : INTRO_VIDEO; s1.type = 'video/mp4'; vidIntro.appendChild(s1);
    marcas.intro_liviana = s1.src === INTRO_VIDEO ? 0 : 1;
    vidIntro.addEventListener('playing', () => { introSonando = true; if (vigiaIntro) { clearTimeout(vigiaIntro); vigiaIntro = 0; } });
    const malo = () => { err = true; if (toque == null && !introSonando) respaldoIntro(); };
    s1.addEventListener('error', malo); vidIntro.addEventListener('error', malo, true);
    const datos = new Promise(ok => { if (vidIntro.readyState >= 2) ok(); vidIntro.addEventListener('loadeddata', ok, { once: true }); s1.addEventListener('error', ok, { once: true }); });
    vidIntro.load();
    vidIntro.addEventListener('playing', () => { marca('intro'); pedirCierre(); etapa('intro'); });
    if (GRABAR) await datos;
    if (vidIntro.duration && isFinite(vidIntro.duration)) IDUR = vidIntro.duration * 1000;
    if (err) { introModo = 'codigo'; pedirRespaldo(); }
    if (GRABAR && introModo === 'video' && !(vidIntro.duration > 0)) { introModo = 'codigo'; pedirRespaldo(); }
  }
  function iniciarIntro() {
    introPedido = true;
    if (introModo !== 'video') return;
    // si en 1,5 s no llega «playing» (o falla), la intro sigue por código
    let esperas = 0;
    const vigila = () => { if (introSonando) return; if (vidIntro.readyState >= 2 && esperas < 2) { esperas++; vigiaIntro = setTimeout(vigila, 1200); } else respaldoIntro(); };
    vigiaIntro = setTimeout(vigila, 2500);
    try { const pr = vidIntro.play(); if (pr && pr.catch) pr.catch(e => { if (!e || e.name !== 'AbortError') respaldoIntro(); }); } catch (e) { respaldoIntro(); }
  }
  function pedirRespaldo() {
    if (respaldoPedido) return; respaldoPedido = true;
    pedirGrupo('introCod', 'high').then(() => { if (!O && listo('orden')) prepararLuz(); });
    pedirGrupo('aperturaCod');
    if (respaldoSrc) respaldoSrc();
  }
  function respaldoIntro() {
    pedirRespaldo();
    if (introModo !== 'video') return;
    introModo = 'codigo'; if (vigiaIntro) { clearTimeout(vigiaIntro); vigiaIntro = 0; }
    // el video de la intro se deja de bajar: la red queda para el respaldo
    try { vidIntro.pause(); [...vidIntro.querySelectorAll('source')].forEach(x => x.remove()); vidIntro.removeAttribute('src'); vidIntro.load(); } catch (e) {}
    vis(vidIntro, false, 'vin');
  }
  // momentos del cierre (modo video), en ms desde el toque: el velo entra en VI y tapa todo en VF
  const VF = () => VDUR - VELO_LLENO, VI = () => VDUR - VELO_ENTRA;
  const durApertura = () => (modo === 'video' && VDUR ? VF() + 4100 : DUR_APERTURA_COD);
  // la imagen del reposo: el cuadro 0 del video de apertura (así el toque no salta); sin video, el encendido
  const reposoImg = () => (modo === 'video' && IMG.reposo ? IMG.reposo : IMG.encendido);
  function medirForzado() { G.vw = -1; medir(); }

  // ---------- LUZ (canvas 2D) ----------
  function datos(img) { const c = document.createElement('canvas'); c.width = MW; c.height = MH; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, MW, MH); return x.getImageData(0, 0, MW, MH).data; }
  function prepararLuz() {
    const d = datos(IMG.orden), z = datos(IMG.zonas), n = MW * MH;
    O = new Float32Array(n); Wt = new Float32Array(n); Zn = new Uint8Array(n);
    for (let i = 0; i < n; i++) { O[i] = d[i * 4] * 256 + d[i * 4 + 1]; Wt[i] = d[i * 4 + 2] / 255; Zn[i] = z[i * 4]; }
    // peso suave (halo alrededor del adorno): desenfoque de caja separable, 2 pasadas
    let a = Float32Array.from(Wt), b = new Float32Array(n);
    const R = 3;
    for (let pas = 0; pas < 2; pas++) {
      for (let y = 0; y < MH; y++) { let s = 0; for (let x = -R; x <= R; x++) s += a[y * MW + clamp(x, 0, MW - 1)]; for (let x = 0; x < MW; x++) { b[y * MW + x] = s / (2 * R + 1); s += a[y * MW + Math.min(x + R + 1, MW - 1)] - a[y * MW + Math.max(x - R, 0)]; } }
      for (let x = 0; x < MW; x++) { let s = 0; for (let y = -R; y <= R; y++) s += b[clamp(y, 0, MH - 1) * MW + x]; for (let y = 0; y < MH; y++) { a[y * MW + x] = s / (2 * R + 1); s += b[Math.min(y + R + 1, MH - 1) * MW + x] - b[Math.max(y - R, 0) * MW + x]; } }
    }
    Ws = new Float32Array(n); const act = [], fi = [], fs = [];
    for (let i = 0; i < n; i++) { Ws[i] = Zn[i] === 9 ? 1 : Math.max(Wt[i], Math.min(1, a[i] * 2.4)); if (Ws[i] > 0.004) act.push(i); if (Zn[i] === 1 && Wt[i] > 0.02) { fi.push(i); fs.push(eIO((O[i] - 400) / 1100)); } }
    ACT = Int32Array.from(act); FILO_I = Int32Array.from(fi); FILO_S = Float32Array.from(fs);
  }
  function prepararLienzos() {
    ctxL = cvLuz.getContext('2d');
    cvMask = document.createElement('canvas'); cvMask.width = MW; cvMask.height = MH; ctxMask = cvMask.getContext('2d');
    imMask = ctxMask.createImageData(MW, MH); m32 = new Uint32Array(imMask.data.buffer);
    cvFront = document.createElement('canvas'); cvFront.width = MW; cvFront.height = MH; ctxFront = cvFront.getContext('2d');
    imFront = ctxFront.createImageData(MW, MH); f32 = new Uint32Array(imFront.data.buffer);
    cvRev = document.createElement('canvas'); ctxRev = cvRev.getContext('2d');
    cvBloom = document.createElement('canvas'); cvBloom.width = 90; cvBloom.height = 160; ctxBloom = cvBloom.getContext('2d');
  }
  // color del frente de luz (oro claro). Little-endian: 0xAABBGGRR
  const FR = 255, FG = 222, FB = 150;
  const px32 = a => ((a & 255) << 24 | FB << 16 | FG << 8 | FR) >>> 0;
  const blanco32 = a => ((a & 255) << 24 | 0xffffff) >>> 0;
  function frente(d) { return d < -70 ? 0 : d < 0 ? sstep(-70, 0, d) : Math.exp(-d / 240); }
  function revEstrella(d) { if (d <= 0) return 0; if (d >= 420) return 1; const p = d / 420; return clamp(p * 1.35 * (0.5 + 0.5 * Math.cos(d * 0.05))); }
  let luzFinalPintada = false;
  const pulso = t => t < DUR_INTRO ? 0 : 0.08 * sstep(3600, 3900, t) + 0.2 * sstep(3600, 4300, t) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (t - 3600) / 2600));
  // si el toque llega con la luz ya completa, el canvas y las capas son la misma imagen: cambio inmediato
  // fundido de la intro/reposo al tocar: 250 ms si se toca a media intro o si el respaldo por código arranca desde el cuadro 0 del video;
  // 200 ms sobre el video de apertura (se lleva el pulso de luz del sello sin que se apague de golpe)
  const fundeLuz = () => (RELLENO || toque == null ? 0 : toque < DUR_INTRO + FUNDE_REPOSO + 50 || (modo === 'codigo' && IMG.reposo && reposoUsado) ? 250 : modo === 'video' ? 200 : 0);
  let reposoUsado = false;
  function pintarLuz(t, alfa) {
    cvLuz.style.opacity = alfa;
    const x = ctxL;
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    const enIntro = t < DUR_INTRO;
    // lo que todavía no llegó no se dibuja (debajo queda el primer cuadro del sobre)
    if (enIntro && !(O && listo('apagado') && listo('encendido'))) { x.clearRect(0, 0, cw, ch); if (listo('apagado')) x.drawImage(IMG.apagado, 0, 0, cw, ch); return; }
    if (!enIntro && !listo('reposo') && !listo('encendido')) { x.clearRect(0, 0, cw, ch); return; }
    if (enIntro) {
      const Gg = sstep(3400, 3600, t);
      m32.fill(blanco32(Math.round(Gg * 255))); f32.fill(0);
      const conFrente = t > 300;
      for (let k = 0; k < ACT.length; k++) {
        const i = ACT[k], d = t - O[i], z = Zn[i];
        const r = z === 9 ? 1 : z >= 6 ? revEstrella(d) : clamp(d / 170);
        const a = Math.max(r * Ws[i], Gg);
        m32[i] = blanco32(Math.round(a * 255));
        if (conFrente) { let f = Wt[i] * frente(d) * (z === 1 ? 1.15 : z >= 6 ? 1.3 : 0.95); if (f > 0.004) f32[i] = px32(Math.round(Math.min(1, f) * 255)); }
      }
      ctxMask.putImageData(imMask, 0, 0);
      ctxRev.globalCompositeOperation = 'copy'; ctxRev.drawImage(cvMask, 0, 0, cw, ch);
      ctxRev.globalCompositeOperation = 'source-in'; ctxRev.drawImage(IMG.encendido, 0, 0, cw, ch);
      x.drawImage(IMG.apagado, 0, 0, cw, ch);
      x.drawImage(cvRev, 0, 0);
      if (conFrente) { ctxFront.putImageData(imFront, 0, 0); brillar(x, 1); }
      luzFinalPintada = false;
    } else {
      let Rp = reposoImg(); if (!(Rp && Rp.complete && Rp.naturalWidth)) Rp = IMG.encendido; reposoUsado = Rp !== IMG.encendido;
      if (introModo === 'video' || Rp === IMG.encendido || !listo('encendido')) x.drawImage(Rp, 0, 0, cw, ch);
      else {   // intro por código + reposo con el cuadro 0 del video: fundido corto del encendido al reposo
        x.drawImage(IMG.encendido, 0, 0, cw, ch);
        const k = sstep(DUR_INTRO, DUR_INTRO + FUNDE_REPOSO, t);
        if (k > 0) { x.globalAlpha = k; x.drawImage(Rp, 0, 0, cw, ch); x.globalAlpha = 1; }
      }
      // cola del frente (estrellas y filigrana siguen brillando un poco al terminar)
      if (t < 4300 && introModo === 'codigo' && O) {
        f32.fill(0);
        for (let k = 0; k < ACT.length; k++) { const i = ACT[k]; const f = Wt[i] * frente(t - O[i]) * 0.95; if (f > 0.004) f32[i] = px32(Math.round(Math.min(1, f) * 255)); }
        ctxFront.putImageData(imFront, 0, 0); brillar(x, 1);
      }
    }
    // destellos que bajan por el filo (intro) y el que lo recorre en reposo
    const S = cw / RES_W;
    const filo = M.filo, xv = filo.vertice[0], smax = clamp((sello.izq * RES_W - 6) / xv, 0.3, 1);
    const enFilo = (s, lado) => { const xx = lado < 0 ? s * xv : RES_W - s * (RES_W - xv); const c = lado < 0 ? filo.izq : filo.der; return [xx * S, (c[0] + c[1] * xx) * S]; };
    const IC = introModo === 'codigo' && !!O;
    if (IC && t > 330 && t < 1650) {
      const p = clamp((t - 400) / 1100), s = eIO(p) * smax / smax; // misma curva que el mapa de orden
      const env = sstep(330, 470, t) * (1 - sstep(1380, 1650, t));
      for (const lado of [-1, 1]) { const [px, py] = enFilo(eIO(p), lado); if (eIO(p) <= smax + 0.02) estrella(x, px, py, cw * 0.075 * env, env, (t * 0.002 + (lado > 0 ? 1 : 0))); }
    }
    // el sello recibe la luz cuando llegan los destellos
    const gS = sstep(1250, 1550, t) * (1 - sstep(1550, 2300, t));
    if (IC && gS > 0.005) halo(x, sello.x * cw, sello.y * ch, sello.r * cw * 1.6, gS * 0.35);
    // estrellitas: destello con parpadeo
    if (IC && t > 2500 && t < 3500 && M.estrellas) M.estrellas.forEach((e, k) => {
      const d = t - (2600 + [1, 0, 2][k] * 130); if (d < 0 || d > 700) return;
      const env = Math.sin(Math.PI * clamp(d / 700)) * (0.75 + 0.25 * Math.cos(d * 0.05));
      estrella(x, e[0] * cw, e[1] * ch, cw * 0.06 * env, env, k);
    });
    // brillo suave general al final
    if (IC && t > 3300 && t < 4100) { const g = Math.sin(Math.PI * clamp((t - 3300) / 800)) * 0.07; halo(x, cw * 0.5, ch * 0.4, cw * 0.95, g); }
    // reposo: pulso suave en el sello y un destello que recorre el filo cada 4 s
    if (t >= DUR_INTRO) {
      halo(x, sello.x * cw, sello.y * ch, sello.r * cw * 1.9, pulso(t));
      const c = t - 5000;
      if (c > 0 && FILO_I) {
        const cc = c % 4000, D = 1500;
        if (cc < D) {
          const s = eIO(cc / D) * smax, env = Math.sin(Math.PI * cc / D);
          f32.fill(0);
          for (let k = 0; k < FILO_I.length; k++) { const i = FILO_I[k]; const g = Math.exp(-Math.pow((FILO_S[k] - s) / 0.06, 2)) * env * Wt[i] * 0.9; if (g > 0.004) f32[i] = px32(Math.round(g * 255)); }
          ctxFront.putImageData(imFront, 0, 0); brillar(x, 0.9);
          for (const lado of [-1, 1]) { const [px, py] = enFilo(s, lado); estrella(x, px, py, cw * 0.05 * env, env * 0.8, lado); }
        }
      }
    }
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  }
  function brillar(x, k) {
    x.globalCompositeOperation = 'lighter';
    x.globalAlpha = k; x.drawImage(cvFront, 0, 0, cw, ch);
    ctxBloom.clearRect(0, 0, 90, 160); ctxBloom.drawImage(cvFront, 0, 0, 90, 160);
    x.globalAlpha = 0.9 * k; x.drawImage(cvBloom, 0, 0, cw, ch);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }
  function halo(x, cx, cy, r, a) {
    if (a <= 0.003) return;
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = clamp(a);
    x.drawImage(sprGrande, cx - r, cy - r, 2 * r, 2 * r);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }
  function estrella(x, cx, cy, r, a, giro) {
    if (r < 0.5 || a <= 0.003) return;
    x.globalCompositeOperation = 'lighter'; x.globalAlpha = clamp(a);
    x.drawImage(spr, cx - r, cy - r, 2 * r, 2 * r);
    x.save(); x.translate(cx, cy); x.rotate(giro * 0.15);
    x.drawImage(sprRayo, -r * 1.6, -r * 0.09, r * 3.2, r * 0.18);
    x.rotate(Math.PI / 2); x.drawImage(sprRayo, -r * 1.25, -r * 0.08, r * 2.5, r * 0.16);
    x.restore();
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }

  // ---------- sprites de destello (por código: solo luz) ----------
  let sprRayo;
  function prepararFx() {
    ctxF = cvFx.getContext('2d');
    const radial = (n, paradas) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); paradas.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, n, n); return c; };
    spr = radial(64, [[0, 'rgba(255,252,235,1)'], [0.18, 'rgba(255,232,170,.85)'], [0.45, 'rgba(240,190,90,.28)'], [1, 'rgba(220,160,60,0)']]);
    sprGrande = radial(128, [[0, 'rgba(255,240,200,1)'], [0.35, 'rgba(255,222,150,.45)'], [0.7, 'rgba(230,180,90,.12)'], [1, 'rgba(220,160,60,0)']]);
    const c = document.createElement('canvas'); c.width = 128; c.height = 16; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, 'rgba(255,230,160,0)'); g.addColorStop(0.5, 'rgba(255,250,230,1)'); g.addColorStop(1, 'rgba(255,230,160,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 16);
    x.globalCompositeOperation = 'destination-in';
    const v = x.createLinearGradient(0, 0, 0, 16); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = v; x.fillRect(0, 0, 128, 16);
    sprRayo = c;
  }

  // ---------- HUMO ----------
  // destino (x, y en fracciones de la caja), tamaño (en anchos de caja), alfa, delante
  const DEST = [
    [0.50, 0.48, 2.2, 1, 0], [0.22, 0.38, 1.9, 1, 0], [0.72, 0.28, 1.9, 1, 0], [0.26, 0.70, 1.9, 1, 0], [0.76, 0.68, 1.9, 1, 0],
    [0.50, 0.12, 1.8, 1, 0], [0.50, 0.92, 2.0, 1, 0], [0.10, 0.10, 1.6, 1, 0], [0.90, 0.10, 1.6, 1, 0], [0.12, 0.92, 1.8, 1, 0], [0.88, 0.92, 1.8, 1, 0],
    [0.40, 0.42, 1.5, 0.75, 1], [0.64, 0.60, 1.4, 0.7, 1], [0.52, 0.24, 1.4, 0.7, 1]];
  const NACE = [0, 11, 1, 2, 13, 3, 4, 12, 5, 6, 7, 8, 9, 10];
  function prepararHumo() {
    const r = rng(2026);
    DEST.forEach((d, i) => {
      const n = { el: el('img', 'humo', d[4] ? humoDelante : humoAtras) };
      const kk = d[4] ? 5 + i % 4 : 1 + i % 4;
      n.srcN = URLS['humo' + kk]; n.srcC = VIDEO ? URLS['humoC' + kk] : n.srcN; n.el.alt = '';
      n.P = [d[0], d[1]]; n.tam = d[2]; n.alfa = d[3];
      n.nace = 600 + NACE.indexOf(i) * 88 + r() * 50;
      n.S = [0.5 + (r() - 0.5) * 0.14, 0.555 + (r() - 0.5) * 0.05];
      n.C = [n.S[0] + (n.P[0] - n.S[0]) * 0.25, Math.min(n.S[1], n.P[1]) - 0.06 - r() * 0.06];
      n.rot0 = r() * 360; n.giro = (r() - 0.5) * 22;
      n.di = 2600 + r() * 300 + (Math.hypot(n.P[0] - 0.5, (n.P[1] - 0.5) * 1.78) < 0.3 ? 0 : 120);
      n.dd = 1900 + r() * 400; if (n.di + n.dd > 5150) n.dd = 5150 - n.di;
      let dx = n.P[0] - 0.5, dy = (n.P[1] - 0.5); const L = Math.hypot(dx, dy) || 1; if (L < 0.05) { dx = 0; dy = -1; } else { dx /= L; dy /= L; }
      n.dir = [dx, dy];
      n.deriva = [(n.P[0] - n.S[0]) * 0.03, (n.P[1] - n.S[1]) * 0.03 - 0.012];
      NUBES.push(n);
    });
  }
  function nubeEn(n, T) {
    if (T < n.nace) return null;
    const pg = clamp((T - n.nace) / (2300 - n.nace));
    const u = eOC(pg);
    let x = bez(n.S[0], n.C[0], n.C[0], n.P[0], u), y = bez(n.S[1], n.C[1], n.C[1], n.P[1], u);
    const s0 = (T - n.nace) / 1000; x += n.deriva[0] * s0; y += n.deriva[1] * s0;
    let esc = lerp(0.14, n.tam, eOQ(pg)), a = n.alfa * sstep(0, 0.22, pg);
    const pd = RELLENO ? 0 : clamp((T - n.di) / n.dd);
    if (pd > 0) {
      const e = eIO(pd);
      x += (n.dir[0] * 0.42) * e; y += (n.dir[1] * 0.42 - 0.22) * e;
      esc *= 1 + 0.45 * eOC(pd);
      a *= 1 - sstep(0.05, 1, pd);
    }
    return { x, y, esc, a, rot: n.rot0 + n.giro * (T / 1000) };
  }

  // ---------- MARIPOSAS ----------
  const QUEDAN = { 1: [0.30, 0.08], 4: [0.74, 0.125], 7: [0.235, 0.86] };
  const SALEN_C = [[0.15, 0.30], [0.68, 0.42], [0.40, 0.62]];
  const SALIDAS = [[-0.32, 0.10], [1.32, 0.04], [0.18, -0.28], [1.3, 0.46], [0.86, -0.28], [-0.3, 0.52]];
  function prepararMariposas() {
    const r = rng(1511);
    let k = 0;
    for (let i = 0; i < 9; i++) {
      const m = { el: el('div', 'mp', capaMp), i };
      m.izq = el('img', 'izq', m.el); m.der = el('img', 'der', m.el); m.izq.alt = m.der.alt = '';
      m.nace = 700 + i * 180;
      m.S = [0.5 + (r() - 0.5) * 0.14, 0.575 + (r() - 0.5) * 0.03];
      m.queda = QUEDAN[i] || null;
      m.fase = r() * 6.28; m.f = 3.9 + r() * 0.9; m.mf = 0.8 + r() * 0.6; m.ma = 0.012 + r() * 0.012;
      if (m.queda) {
        const H = m.queda;
        m.dur = 3300 + r() * 500;
        m.C1 = [m.S[0] + (H[0] < 0.5 ? -1 : 1) * (0.06 + r() * 0.1), m.S[1] - 0.24 - r() * 0.08];
        m.C2 = [H[0] + (H[0] < 0.5 ? 0.18 : -0.18), H[1] - 0.10 - r() * 0.08];
        m.E = H; m.tam = 0.115 + r() * 0.02;
      } else {
        const E = SALIDAS[k++];
        m.dur = 2500 + r() * 900;
        m.C1 = [m.S[0] + (E[0] < 0.5 ? -1 : 1) * (0.08 + r() * 0.16), m.S[1] - 0.2 - r() * 0.12];
        m.C2 = [lerp(m.S[0], E[0], 0.6) + (r() - 0.5) * 0.3, lerp(m.S[1], E[1], 0.5) - 0.08];
        m.E = E; m.tam = 0.19 + r() * 0.1;
      }
      m.hx = 2900 + r() * 700; m.hy = 2100 + r() * 600; m.hf = r() * 6.28;
      MPS.push(m);
    }
    // las 3 que se quedan cuando la apertura es el video: salen del humo del final y van a su sitio cerca del arco
    Object.values(QUEDAN).forEach((H, k) => {
      const m = { el: el('div', 'mp', capaMp), i: 20 + k, queda: H, cierre: true };
      m.izq = el('img', 'izq', m.el); m.der = el('img', 'der', m.el); m.izq.alt = m.der.alt = '';
      const lado = H[0] < 0.5 ? -1 : 1;
      m.retraso = -380 + k * 190;
      // salen de donde el video deja las suyas (últimos cuadros: izquierda arriba, centro derecha, centro abajo) y del mismo tamaño
      m.S = SALEN_C[k];
      m.C1 = [m.S[0] + (H[0] - m.S[0]) * 0.25 + (r() - 0.5) * 0.08, m.S[1] - 0.12 - r() * 0.06];
      m.C2 = [H[0] - lado * 0.14, H[1] - 0.07 - r() * 0.05];
      m.E = H; m.tam = 0.125 + r() * 0.02; m.tam0 = m.tam * 1.15; m.dur = 2600 + r() * 500;
      m.fase = r() * 6.28; m.f = 3.9 + r() * 0.9; m.mf = 0.8 + r() * 0.6; m.ma = 0.012 + r() * 0.01;
      m.hx = 2900 + r() * 700; m.hy = 2100 + r() * 600; m.hf = r() * 6.28;
      MPS_C.push(m);
    });
  }
  const MPS_C = [];
  const activas = () => (modo === 'video' ? MPS_C : MPS);
  function posMp(m, T) {
    const p = clamp((T - m.nace) / m.dur);
    const u = m.queda ? eIO(p) : 0.42 * p + 0.58 * p * p;
    let x = bez(m.S[0], m.C1[0], m.C2[0], m.E[0], u), y = bez(m.S[1], m.C1[1], m.C2[1], m.E[1], u);
    const vive = (T - m.nace) / 1000;
    const me = sstep(0, 0.6, vive) * (m.queda ? 1 - sstep(0.75, 1, p) : 1);
    x += m.ma * Math.sin(2 * Math.PI * m.mf * vive + m.fase) * me;
    if (m.queda) {
      const ll = sstep(m.nace + m.dur - 700, m.nace + m.dur + 900, T);
      x += ll * (0.024 * Math.sin(2 * Math.PI * T / m.hx + m.hf) + 0.008 * Math.sin(2 * Math.PI * T / 1370 + m.hf * 2));
      y += ll * (0.018 * Math.sin(2 * Math.PI * T / m.hy + m.hf * 1.3) + 0.006 * Math.sin(2 * Math.PI * T / 910));
    }
    return [x, y];
  }
  function aleteo(m, T) {
    // ángulo de cada ala (grados): bajada rápida, subida más lenta
    const vive = T - m.nace;
    let f = m.f, amp = 1;
    if (m.queda) { const ll = sstep(m.nace + m.dur - 600, m.nace + m.dur + 800, T); f = lerp(m.f, 2.6, ll); amp = lerp(1, 0.55 + 0.45 * sstep(-0.3, 0.6, Math.sin(2 * Math.PI * T / 2700 + m.fase)), ll); }
    // fase integrada (frecuencia que cambia sin saltos): aproximación con la media
    const fase = 2 * Math.PI * (f * vive / 1000) + m.fase;
    const s = Math.sin(fase + 0.45 * Math.sin(fase));
    return { ang: lerp(14, 74, (0.5 + 0.5 * s) * amp + (1 - amp) * 0.15), sube: s };
  }
  function pintarMariposas(T) {
    const act = activas();
    for (const m of MPS.concat(MPS_C)) if (!act.includes(m) && m.vis !== false) { m.el.style.visibility = 'hidden'; m.el.style.opacity = 0; m.vis = false; }
    for (const m of act) {
      if (esGuia(m)) continue;
      if (m.cierre) m.nace = VF() + m.retraso;
      const vive = T - m.nace;
      const fin = m.queda ? Infinity : m.nace + m.dur;
      if (vive < 0 || T > fin + 50) { if (m.vis !== false) { m.el.style.opacity = 0; m.el.style.visibility = 'hidden'; m.vis = false; } continue; }
      if (m.vis !== true) { m.el.style.visibility = 'visible'; m.vis = true; }
      const [x, y] = posMp(m, T);
      const [xa, ya] = posMp(m, T - 70), [xb, yb] = posMp(m, T + 70);
      const vx = (xb - xa) * G.W, vy = (yb - ya) * G.H, vel = Math.hypot(vx, vy) / 0.14; // px/s
      const rumbo = Math.atan2(vx, -vy) * 180 / Math.PI;
      const w = sstep(30, 160, vel);
      const reposo = 8 * Math.sin(2 * Math.PI * T / 3300 + m.fase);
      let ang = w * rumbo + (1 - w) * reposo;
      ang = clamp(ang, -70, 70); // ladeo natural, nunca de cabeza
      const tam = lerp(m.tam0 || 0.045, m.tam, eOC(vive / 1500));
      const al = aleteo(m, T);
      const yb2 = y - 0.004 * al.sube;
      const base = 0.3 * G.W, s = tam / 0.3;
      m.el.style.transform = `translate3d(${(PX(x) - base / 2).toFixed(2)}px,${(PY(yb2) - base / 2).toFixed(2)}px,0) rotate(${ang.toFixed(2)}deg) scale(${s.toFixed(4)})`;
      m.el.style.opacity = (sstep(0, 320, vive)).toFixed(3);
      m.izq.style.transform = `rotateY(${al.ang.toFixed(1)}deg)`;
      m.der.style.transform = `rotateY(${(-al.ang).toFixed(1)}deg)`;
      // al liberarse la página, la mariposa de arriba a la derecha pasa a ser la GUÍA de la tarjeta (se le entrega tal cual está)
      if (SOBRE_PAGINA && m.queda === QUEDAN[4] && !guiaEntregada && thActual >= 5200) {
        guiaEntregada = true;
        gancho('guia', { el: m.el, izq: m.izq, der: m.der, x: PX(x), y: PY(yb2) + (window.scrollY || 0), ang, s, base, ala: al.ang, vx: vx, vy: vy });
      }
    }
  }
  const esGuia = m => SOBRE_PAGINA && guiaEntregada && m.queda === QUEDAN[4];
  function pintarEstelas(x, T) {
    const D = G.dpr, PASO = 32;
    for (const m of activas()) {
      if (T < m.nace || esGuia(m)) continue;
      const fin = m.queda ? Infinity : m.nace + m.dur;
      const j0 = Math.ceil((T - 650) / PASO), j1 = Math.floor(T / PASO);
      for (let j = j0; j <= j1; j++) {
        const te = j * PASO; if (te < m.nace + 140 || te > fin) continue;
        const h1 = hash(m.i * 7919 + 13, j), h2 = hash(m.i * 104729 + 7, j), h3 = hash(m.i * 31 + 5, j * 3 + 1);
        // menos chispas cuando revolotea despacio
        if (m.queda && te > m.nace + m.dur - 300 && h3 > 0.38) continue;
        const vida = 420 + 260 * h1, a = T - te; if (a > vida) continue;
        const [bx, by] = posMp(m, te);
        const tam = lerp(m.tam0 || 0.045, m.tam, eOC((te - m.nace) / 1500));
        const px = PX(bx + (h1 - 0.5) * tam * 0.45 + (h2 - 0.5) * 0.02 * a / 1000);
        const py = PY(by + tam * 0.12 + (h2 - 0.5) * tam * 0.3) + 26 * (a / 1000) * (G.H / 844) * 1.6;
        const k = 1 - a / vida;
        const alfa = k * k * (0.6 + 0.4 * Math.sin(a * 0.03 + j));
        const r = (1.6 + 3.2 * h3) * (tam / 0.2) * (G.H / 844) * D * (0.7 + 0.3 * k);
        x.globalAlpha = clamp(alfa);
        x.drawImage(spr, px * D - r, py * D - r, 2 * r, 2 * r);
      }
    }
  }
  function pintarChispasSello(x, T) {
    if (T < 0 || T > 1300) return;
    const D = G.dpr, cx = PX(sello.x), cy = PY(sello.y), R = sello.r * G.W;
    for (let j = 0; j < 46; j++) {
      const h1 = hash(9001, j), h2 = hash(9002, j), h3 = hash(9003, j), h4 = hash(9004, j);
      const t0 = h4 * 160, a = T - t0; if (a < 0) continue;
      const vida = 600 + 600 * h3; if (a > vida) continue;
      const ang = h1 * Math.PI * 2, r0 = R * (0.2 + 0.75 * Math.sqrt(h2));
      const v = R * (0.6 + 1.5 * h3) / 1000;
      const s = a; const ex = 1 - Math.exp(-s / 380);
      const px = cx + Math.cos(ang) * (r0 + v * 380 * ex * 1.6), py = cy + Math.sin(ang) * (r0 + v * 380 * ex * 1.6) - 0.05 * G.H * eOC(a / vida) + 0.04 * G.H * eIQ(a / vida);
      const k = 1 - a / vida;
      x.globalAlpha = clamp(k * (0.65 + 0.35 * Math.sin(a * 0.04 + j)));
      const r = (1.5 + 4 * h2) * (G.H / 844) * D;
      x.drawImage(spr, px * D - r, py * D - r, 2 * r, 2 * r);
    }
  }

  // ---------- RENDER (función de t) ----------
  let fxSucio = true, ultimo = {};
  const vis = (e, v, k) => { if (ultimo[k] !== v) { e.style.visibility = v ? 'visible' : 'hidden'; ultimo[k] = v; } };
  // ---------- al terminar: soltar todo lo de la entrada (memoria: Safari de iPhone mata la pestaña si se pasa) ----------
  let liberado = false;
  function liberar() {
    if (liberado) return; liberado = true;
    [vid, vidIntro].forEach(v => { try { v.pause(); [...v.querySelectorAll('source')].forEach(x => x.remove()); v.removeAttribute('src'); v.removeAttribute('poster'); v.load(); } catch (e) {} v.remove(); });
    [cvLuz, cvRev, cvMask, cvFront, cvBloom].forEach(c => { if (c) { c.width = 0; c.height = 0; } });
    caja.remove(); velo.remove(); humoAtras.remove(); humoDelante.remove(); lados.remove(); desliza.remove(); dedo.remove(); onda.remove();
    NUBES.forEach(n => { n.el.removeAttribute('src'); }); NUBES.length = 0;
    MPS.forEach(m => m.el.remove()); MPS.length = 0;
    Object.values(IMG).forEach(i => { try { i.removeAttribute('src'); } catch (e) {} }); IMG = {};
    ctxF.setTransform(1, 0, 0, 1, 0, 0); ctxF.clearRect(0, 0, cvFx.width, cvFx.height); cvFx.width = 0; cvFx.height = 0;
    raiz.classList.remove('fondo'); raiz.style.background = 'transparent';
    etapa('liberada');
  }
  function render(t) {
    if (!M) return;
    tAhora = t;
    if (liberado) {
      // solo quedan las dos mariposas de la portada (la guía ya es de la tarjeta); se van con la portada al bajar
      const T = t - toque, lejos = (window.scrollY || 0) > G.H * 1.3;
      if (!lejos) pintarMariposas(T); else MPS_C.forEach(m => { if (m.vis !== false) { m.el.style.visibility = 'hidden'; m.vis = false; } });
      return;
    }
    const T = toque == null ? -1e9 : t - toque;
    const abierto = toque != null && T >= 0;
    // LUZ: hasta el toque y 250 ms más (se funde sobre las capas, que son la misma imagen)
    const FL = fundeLuz();
    const IV = introModo === 'video';
    const tl = abierto ? toque : t;                 // tiempo de la intro (se congela al tocar)
    const fTq = abierto ? 1 - sstep(0, FL, T) : 1;  // fundido de la intro al tocar
    // INTRO EN VIDEO: quieto en su primer cuadro hasta 400 ms, corre 400-3600, se queda en el último y el reposo entra encima en 250 ms
    const viVis = IV && (!abierto || T < FL) && tl < DUR_INTRO + FUNDE_REPOSO;
    vis(vidIntro, viVis, 'vin');
    if (viVis) vidIntro.style.opacity = fTq.toFixed(3);
    // CANVAS: intro por código y reposo
    const luzVis = (!abierto || T < FL) && (!IV || tl >= DUR_INTRO);
    vis(cvLuz, luzVis, 'luz');
    if (luzVis) pintarLuz(tl, fTq * (IV ? sstep(DUR_INTRO, DUR_INTRO + FUNDE_REPOSO, tl) : 1));
    // CAPAS DEL SOBRE
    const V = modo === 'video';
    const vf = V ? VF() : 0, vi = V ? VI() : 0;
    // VIDEO de la apertura: desde el toque hasta que el velo lo tapa del todo
    const vVis = V && abierto && T < vf + 60;
    vis(vid, vVis, 'vid');
    if (vVis) vid.style.opacity = 1;
    // VELO: color medio del humo del video; entra en vi, tapa todo en vf y se va (bajo las nubes) entre vf+150 y vf+950
    const va = V && abierto ? (T < vf ? eIO((T - vi) / (vf - vi)) : 1 - eIO((T - vf - 150) / 800)) : 0;
    velo.style.opacity = clamp(va).toFixed(3); vis(velo, va > 0.002, 'velo');
    const sobreVis = !V && abierto && T < CAMBIO + 260;
    [imAbierto, imCuerpo].forEach((e, k) => vis(e, sobreVis, 'sob' + k));
    vis(luzMarco, sobreVis, 'luzint');
    if (sobreVis) {
      luzInt.style.opacity = (0.95 * eOC((T - 280) / 1400)).toFixed(3);
      luzInt.style.transform = `scale(${lerp(0.45, 1.35, eOC((T - 250) / 1900)).toFixed(4)})`;
      // solapa: gira sobre el borde de arriba y sale
      const ps = clamp((T - 250) / 1250), ang = 100 * eIO(ps);
      vis(imSolapa, ang < 96, 'sol');
      if (ang < 96) imSolapa.style.transform = `rotateX(${ang.toFixed(2)}deg)`;
      // sello: brilla y se deshace
      const sv = T < 420; vis(imSello, sv, 'sel');
      if (sv) { imSello.style.opacity = (1 - sstep(60, 400, T)).toFixed(3); imSello.style.transform = `scale(${(1 + 0.12 * eOC(T / 420)).toFixed(4)})`; }
      // etiqueta: se suelta, se mece y cae
      const tt = T - 70 - fundeLuz(); const ev = tt < 1400; vis(imEtiqueta, ev, 'eti');
      if (ev) {
        const caida = tt > 0 ? 0.66 * G.H * eIQ(tt / 1150) : 0;
        const giro = tt > 0 ? 9 * Math.sin(tt * 0.011) * Math.exp(-tt / 700) + 12 * eIQ(tt / 1150) : 0;
        const dx = tt > 0 ? 0.035 * G.W * eIQ(tt / 1150) : 0;
        imEtiqueta.style.transform = `translate3d(${dx.toFixed(2)}px,${caida.toFixed(2)}px,0) rotate(${giro.toFixed(2)}deg)`;
      }
    } else { vis(imSolapa, false, 'sol'); vis(imSello, !abierto ? false : false, 'sel'); vis(imEtiqueta, false, 'eti'); }
    // PORTADA
    // el cambio va debajo del humo y además con un fundido corto (por si el humo deja pasar algo)
    // reloj del humo, la portada y el cierre: en modo video, el «2400» del código cae en c0
    const Th = V ? T - vf + CAMBIO + 150 : T; thActual = Th;   // en modo video el humo empieza a abrirse apenas el velo está lleno
    const porVis = abierto && (V ? T >= vf - 30 : T >= CAMBIO - 120);
    if (SOBRE_PAGINA) {
      // la página ya está debajo: el fondo de la entrada se vuelve transparente bajo el velo y la portada viva hace el acercamiento
      raiz.style.background = porVis ? 'transparent' : '';
      if (porVis) { raiz.classList.remove('fondo'); marca('portada'); }
      if (abierto && Th >= 5200) marca('libre');
      if (abierto && Th >= 6800 && !GRABAR2) setTimeout(liberar, 0);
      raiz.style.pointerEvents = abierto ? 'none' : '';
      gancho('cuadro', { T, Th, abierto, porVis, escala: porVis ? lerp(1.12, 1, eIO((Th - 2600) / 2600)) : 1.12, desliza: abierto ? sstep(5200, 6000, Th) : 0, libre: abierto && Th >= 5200 });
    }
    vis(imPortada, porVis && !SOBRE_PAGINA, 'por');
    if (porVis) imPortada.style.opacity = V ? 1 : sstep(CAMBIO - 120, CAMBIO + 240, T).toFixed(3);
    if (porVis) imPortada.style.transform = `scale(${lerp(1.12, 1, eIO((Th - 2600) / 2600)).toFixed(4)})`;
    lados.style.opacity = porVis && !SOBRE_PAGINA ? sstep(CAMBIO, CAMBIO + 1600, Th).toFixed(3) : 0;
    // HUMO
    for (const n of NUBES) {
      const s = abierto && (!V || T > vi - 20) ? nubeEn(n, Th) : null;
      if (s && V) s.a *= sstep(vi, vf - 150, T);
      if (cargaCierre || s) { const src = V ? n.srcC : n.srcN; if (n.el.getAttribute('src') !== src) n.el.setAttribute('src', src); }   // solo se baja cuando hace falta
      if (!s || s.a < 0.003) { if (n.vis !== false) { n.el.style.opacity = 0; n.el.style.visibility = 'hidden'; n.vis = false; } continue; }
      if (n.vis !== true) { n.el.style.visibility = 'visible'; n.vis = true; }
      const b = G.nb;
      n.el.style.transform = `translate3d(${(PX(s.x) - b / 2).toFixed(2)}px,${(PY(s.y) - b / 2).toFixed(2)}px,0) rotate(${s.rot.toFixed(2)}deg) scale(${(s.esc * G.W / b).toFixed(4)})`;
      n.el.style.opacity = s.a.toFixed(3);
    }
    // MARIPOSAS
    if (abierto) pintarMariposas(T); else MPS.forEach(m => { if (m.vis !== false) { m.el.style.visibility = 'hidden'; m.vis = false; } });
    // FX (estelas, destellos del sello)
    const x = ctxF;
    if (abierto && T < 1e9) {
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      x.clearRect(0, 0, cvFx.width, cvFx.height);
      x.globalCompositeOperation = 'lighter';
      const D = G.dpr;
      // tocó y la apertura todavía no puede arrancar: el sello responde con un pulso de luz mientras espera
      if ((V && !vidSonando && !GRABAR2) || (!V && esperaCod)) {
        const q = performance.now() - (marcas.toque || 0), k = 0.5 - 0.5 * Math.cos(2 * Math.PI * q / 1100);
        const g = sstep(0, 160, q) * (0.45 + 0.4 * k), r = sello.r * G.W * (2.1 + 0.35 * k) * D;
        x.globalAlpha = clamp(g); x.drawImage(sprGrande, PX(sello.x) * D - r, PY(sello.y) * D - r, 2 * r, 2 * r);
      }
      // brillo del sello al tocar
      if (T < 700 && !V && !esperaCod) {
        const g0 = pulso(toque) * 1.4;
        const g = Math.max(g0, sstep(0, 110, T)) * (1 - sstep(140, 650, T));
        const r = sello.r * G.W * (2.2 + 0.8 * eOC(T / 600)) * D;
        x.globalAlpha = clamp(g * 0.9); x.drawImage(sprGrande, PX(sello.x) * D - r, PY(sello.y) * D - r, 2 * r, 2 * r);
      }
      if (!V) pintarChispasSello(x, T);
      pintarEstelas(x, T);
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      fxSucio = true;
    } else if (fxSucio) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cvFx.width, cvFx.height); fxSucio = false; }
    // DESLIZA
    const dv = abierto ? sstep(5200, 6000, Th) : 0;
    desliza.style.opacity = SOBRE_PAGINA ? 0 : dv.toFixed(3);
    if (dv > 0) flecha.style.transform = `translateY(${(-4 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (Th - 5200) / 1600))).toFixed(2)}px)`;
    // DEDO (marca del toque en la grabación)
    if (DEDO && toque != null) {
      const Td = t - toque;
      const a = sstep(-650, -300, Td) * (1 - sstep(220, 650, Td));
      const cx = PX(sello.x), cy = PY(sello.y + 0.01);
      dedo.style.opacity = a.toFixed(3);
      const sc = Td < 0 ? lerp(1.3, 1, eOC((Td + 650) / 650)) : 1 - 0.18 * Math.sin(Math.PI * clamp(Td / 260));
      dedo.style.transform = `translate3d(${cx}px,${cy}px,0) scale(${sc.toFixed(3)})`;
      const pa = clamp(Td / 650);
      onda.style.opacity = Td >= 0 && Td < 650 ? (0.8 * (1 - pa)).toFixed(3) : 0;
      onda.style.transform = `translate3d(${cx}px,${cy}px,0) scale(${(1 + 1.6 * eOC(pa)).toFixed(3)})`;
    }
  }

  // ---------- reloj ----------
  let vidAcabo = false;
  function cuadro(now) {
    if (!corriendo) return;
    medir();
    let t = now - t0;
    // intro en video: el tiempo de 400 a 3600 lo manda el video (si se traba o tarda en arrancar, todo espera)
    if (toque == null && !introAcabo && introModo === 'video') {
      if (t >= INTRO_INI && !introPedido) iniciarIntro();
      if (introPedido && introModo === 'video') {
        if (!introSonando) { t = Math.min(t, INTRO_INI); t0 = now - t; }
        else if (!vidIntro.ended) { t = INTRO_INI + vidIntro.currentTime * 1000; t0 = now - t; }
        else introAcabo = true;
      }
    }
    // intro por código: espera (quieta en el primer cuadro) a tener el sobre apagado, el encendido y el mapa de la luz
    if (toque == null && introModo === 'codigo') {
      if (!(O && listo('apagado') && listo('encendido'))) { t = Math.min(t, INTRO_INI); t0 = now - t; }
      else if (t >= INTRO_INI) { marca('intro'); pedirCierre(); if (!introCodAvisada) { introCodAvisada = true; etapa('intro'); } }
    }
    if (M && t >= 300) marca('tocable');
    // en modo video el tiempo de la apertura lo manda el video (si se traba, todo espera con él)
    if (modo === 'video' && toque != null) {
      if (!vidSonando) toque = t;
      else if (!vid.ended && !vidAcabo) toque = t - vid.currentTime * 1000;
      if (vid.ended) vidAcabo = true;
    }
    // respaldo de la apertura: arranca cuando sus piezas están (mientras, el sello sigue latiendo)
    if (modo === 'codigo' && toque != null && esperaCod) {
      if (['encendido', 'abierto', 'cuerpo', 'solapa', 'sello', 'etiqueta'].every(listo) || t - esperaCod > 8000) { esperaCod = 0; toque = t; marca('abre'); etapa('apertura'); }
      else toque = t;
    }
    render(t);
    requestAnimationFrame(cuadro);
  }
  function play() { if (GRABAR2 || corriendo) return; corriendo = true; t0 = performance.now() - tAhora; requestAnimationFrame(cuadro); }
  let esperaCod = 0, introCodAvisada = false;
  function respaldo() {
    pedirRespaldo();
    if (modo !== 'video') return;
    modo = 'codigo'; if (vigia) { clearTimeout(vigia); vigia = 0; }
    // el video se deja de bajar: el ancho de banda queda para las piezas del respaldo
    try { vid.pause(); [...vid.querySelectorAll('source')].forEach(x => x.remove()); vid.removeAttribute('src'); vid.load(); } catch (e) {}
    vis(vid, false, 'vid'); etapa('apertura');
    toque = tAhora;   // la apertura por código arranca apenas estén sus piezas
    esperaCod = tAhora || 1;
  }
  function tocar() {
    if (GRABAR2 || toque != null || !M) return;
    if (tAhora < 300) return;
    toque = tAhora; marca('toque');
    // el botón [data-abrir] del sitio: la música arranca dentro de este mismo toque
    try { const ab = document.querySelector('#portada [data-abrir]'); if (ab) ab.click(); } catch (e) {}
    if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
    try { vidIntro.pause(); } catch (e) {}
    pedirCierre();
    if (modo === 'codigo') { esperaCod = tAhora || 1; pedirRespaldo(); return; }
    if (modo === 'video') {
      if (vidError) { modo = 'codigo'; esperaCod = tAhora || 1; pedirRespaldo(); return; }
      // play() dentro del gesto (en iPhone solo así empieza a bajar); si en 4 s no puede correr, respaldo por código (el sello late mientras).
      // Si a los 4 s el video está llegando y le falta poco, se le dan 2 s más.
      let extra = false;
      const vigilaAp = () => { if (vidSonando || modo !== 'video') return; let b = 0; try { b = vid.buffered.length ? vid.buffered.end(vid.buffered.length - 1) : 0; } catch (e) {} if (!extra && vid.readyState >= 3 && b > (vid.duration || 6.4) * 0.6) { extra = true; pedirRespaldo(); vigia = setTimeout(vigilaAp, 2000); } else respaldo(); };
      vigia = setTimeout(vigilaAp, 4000);
      try {
        vid.currentTime = 0;
        const pr = vid.play();
        if (pr && pr.catch) pr.catch(e => { if (!e || e.name !== 'AbortError') respaldo(); });
      } catch (e) { respaldo(); }
    }
  }
  // seek: pinta el cuadro EXACTO de ese instante; con video, lo mueve y espera a que pinte ese cuadro
  async function seek(ms) {
    medir(); const t = Math.max(0, ms);
    render(t);
    // al centro del cuadro (videos a 30 fps): pedir el tiempo exacto del borde a veces muestra el cuadro anterior
    const centro = (ms, v) => clamp((Math.floor(ms * 0.03 + 1e-3) + 0.5) / 30, 0.5 / 30, Math.max(0, v.duration - 0.5 / 30));
    const espera = async (v, obj) => {
      if (Math.abs(v.currentTime - obj) > 0.0005 || v.readyState < 2) {
        await new Promise(ok => { const fin = () => { clearTimeout(tm); ok(); }; const tm = setTimeout(fin, 4000); v.addEventListener('seeked', fin, { once: true }); v.currentTime = obj; });
      }
      await new Promise(ok => (v.requestVideoFrameCallback ? (v.requestVideoFrameCallback(() => ok()), setTimeout(ok, 120)) : requestAnimationFrame(() => requestAnimationFrame(ok))));
    };
    const tl = toque != null && t >= toque ? toque : t;
    if (introModo === 'video' && tl < DUR_INTRO + FUNDE_REPOSO && (toque == null || t - toque < fundeLuz())) {
      await espera(vidIntro, centro(tl - INTRO_INI, vidIntro));
    }
    if (modo === 'video' && toque != null) {
      const T = t - toque;
      if (T >= 0 && T < VF() + 60) {
        const obj = centro(T, vid);
        if (Math.abs(vid.currentTime - obj) > 0.0005 || vid.readyState < 2) {
          await new Promise(ok => { const fin = () => { clearTimeout(tm); ok(); }; const tm = setTimeout(fin, 4000); vid.addEventListener('seeked', fin, { once: true }); vid.currentTime = obj; });
        }
        await new Promise(ok => (vid.requestVideoFrameCallback ? (vid.requestVideoFrameCallback(() => ok()), setTimeout(ok, 120)) : requestAnimationFrame(() => requestAnimationFrame(ok))));
      }
    }
    return true;
  }
  // En pantallas táctiles la activación para reproducir audio llega con el click.
  zona.addEventListener('click', e => { e.preventDefault(); tocar(); });
  addEventListener('resize', () => { if (medir() && !corriendo) render(tAhora); });

  const lista = cargar().then(() => { render(0); if (!GRABAR2) play(); return true; });
  lista.catch(e => console.error(e));
  window.ENTRADA = { marcas, get guiaEntregada() { return guiaEntregada; }, lista, seek, play, tocar, DUR_INTRO, TOQUE_GRABAR, get DUR_APERTURA() { return durApertura(); }, get t() { return tAhora; }, get toque() { return toque; }, get modo() { return modo; }, get introModo() { return introModo; }, get VDUR() { return VDUR; } };
})();
