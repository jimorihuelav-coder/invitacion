/* =====================================================================
   InvitaciónYa — NÚCLEO DE EFECTOS ANIMADOS
   Un solo <canvas id="iyfx"> fijo a pantalla completa, encima de todo y
   sin capturar toques. Cada efecto vive en su propio archivo
   (assets/efectos/<tipo>.js) y se registra así:

     IYFX.registrar('petalos', function (cfg, api) {
       // cfg: { colores:[...], densidad:1, capa:'frente', ... }  (del tema)
       // api: { rand, entre, elegir, ancho(), alto(), dpr, movil, sprite(),
       //        canvas, ctx, raiz }
       return {
         iniciar:   function (w, h) {},          // una vez, y tras cada resize
         cuadro:    function (ctx, dt, t, w, h) {},  // cada frame (dt en s, clamp 0.05)
         evento:    function (nombre) {},        // 'abrir' al abrir la invitación
         redimensionar: function (w, h) {}       // opcional
       };
     });

   Reglas: el canvas se limpia antes de cada cuadro (el efecto no limpia).
   Se pausa con la pestaña oculta. Con prefers-reduced-motion NO corre.
   En celular (ancho < 560) usar api.movil para bajar la cantidad.
   La configuración llega en window.IYFX_CFG = { tipo, colores, densidad, ... }.
   ===================================================================== */
(function () {
  'use strict';
  var abierto = false, esperaAbrir = false;
  var fabricas = {}, activo = null, canvas, ctx, dpr = 1, W = 0, H = 0, ultimo = 0, t = 0, corriendo = false, pendientes = [];
  var reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rand() { return Math.random(); }
  function entre(a, b) { return a + Math.random() * (b - a); }
  function elegir(arr) { return arr[(Math.random() * arr.length) | 0]; }

  /* Pre-renderiza una forma en un canvas pequeño para dibujarla barato con drawImage */
  var cacheSprites = {};
  function sprite(clave, tam, dibujar) {
    if (cacheSprites[clave]) return cacheSprites[clave];
    var c = document.createElement('canvas');
    var s = Math.ceil(tam * dpr);
    c.width = c.height = s;
    var x = c.getContext('2d');
    x.scale(dpr, dpr);
    dibujar(x, tam);
    return (cacheSprites[clave] = c);
  }

  var api = {
    rand: rand, entre: entre, elegir: elegir, sprite: sprite,
    ancho: function () { return W; }, alto: function () { return H; },
    get dpr() { return dpr; }, get movil() { return W < 560; },
    get canvas() { return canvas; }, get ctx() { return ctx; },
    raiz: document.documentElement,
    /* 1 con la página arriba; baja hasta `min` (0..1) al bajar ~90 % de una pantalla.
       Los efectos de ESCENA (olas, banderines, niebla, arcoíris…) multiplican su alfa
       por esto para no tapar las tarjetas al hacer scroll. */
    factorScroll: function (min) {
      var m = (typeof min === 'number') ? min : 0.25;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      var f = 1 - y / Math.max(1, H * 0.9);
      if (f < 0) f = 0;
      return m + (1 - m) * f;
    },
    /* true hasta que se abre la invitación (para efectos que quieran ser discretos en la portada) */
    get cerrado() { return !abierto; }
  };

  function medir() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function bucle(ahora) {
    if (!corriendo) return;
    var dt = ultimo ? Math.min((ahora - ultimo) / 1000, 0.05) : 0.016;
    ultimo = ahora; t += dt;
    ctx.clearRect(0, 0, W, H);
    try { activo.cuadro(ctx, dt, t, W, H); } catch (e) { corriendo = false; if (window.console) console.warn('IYFX', e); return; }
    requestAnimationFrame(bucle);
  }
  function arrancar() {
    if (corriendo || !activo || document.hidden) return;
    corriendo = true; ultimo = 0; requestAnimationFrame(bucle);
  }
  function parar() { corriendo = false; }

  function iniciar(cfg) {
    var fab = fabricas[cfg.tipo];
    if (!fab) { pendientes.push(cfg); return; }
    canvas = document.getElementById('iyfx');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'iyfx';
      document.body.appendChild(canvas);
    }
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:' + (cfg.z || 350) + ';' + (cfg.estilo || '');
    ctx = canvas.getContext('2d');
    medir();
    activo = fab(cfg, api) || null;
    if (!activo) return;
    if (activo.iniciar) activo.iniciar(W, H);
    /* cfg.inicio === 'abrir': el efecto no corre en la portada (portadas temáticas
       interactivas), arranca cuando se abre la invitación */
    if (cfg.inicio === 'abrir' && !abierto) esperaAbrir = true; else arrancar();
    var tmr, Wprev = W, Hprev = H;
    window.addEventListener('resize', function () {
      clearTimeout(tmr);
      tmr = setTimeout(function () {
        medir();
        /* En el celular, al hacer scroll cambia solo la ALTURA (la barra del navegador se esconde): ahí NO se
           reinician las partículas (desaparecían y reaparecían en otro sitio). Solo con cambio de ancho o de
           altura grande (giro, teclado) se vuelve a repartir todo. 2026-10-06 */
        var giro = W !== Wprev || Math.abs(H - Hprev) > Hprev * .3;
        Wprev = W; Hprev = H;
        if (!giro) return;
        if (activo.redimensionar) activo.redimensionar(W, H); else if (activo.iniciar) activo.iniciar(W, H);
      }, 150);
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) parar(); else if (!esperaAbrir) arrancar(); });
  }

  window.IYFX = {
    registrar: function (nombre, fabrica) {
      fabricas[nombre] = fabrica;
      var p = pendientes; pendientes = [];
      p.forEach(function (c) { if (c.tipo === nombre) iniciar(c); else pendientes.push(c); });
    },
    iniciar: function (cfg) { if (reducido || !cfg || !cfg.tipo) return; iniciar(cfg); },
    evento: function (nombre) {
      if (nombre === 'abrir') { abierto = true; if (esperaAbrir) { esperaAbrir = false; arrancar(); } }
      if (activo && activo.evento) { try { activo.evento(nombre); } catch (e) {} }
    },
    parar: parar, reanudar: arrancar
  };

  /* Arranque automático con la config que imprime el PHP */
  function auto() { if (window.IYFX_CFG) window.IYFX.iniciar(window.IYFX_CFG); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})();
