/* Efecto «nieve»: copos de nieve de seis puntas dibujados como cristales
   (dendrita con ramitas, estrella de placas y aguja con hexágono), en tres
   profundidades: lejos pequeños y lentos, en medio nítidos y girando, y
   cerca unos pocos grandes y borrosos, como fuera de foco. Caen despacio
   meciéndose; de vez en cuando uno lanza un destello plateado. En fondo
   oscuro brillan con halo; en claro llevan color y un filo fino para verse.
   Al abrir: un estallido de copos sale del centro y frena en el aire, y un
   velo de aurora (verde y lila, muy suave) ondula arriba y se desvanece. */
IYFX.registrar('nieve', function (cfg, api) {
  var BASE = ['#9CC4EE', '#B9A7E0', '#E3F0FC'];
  var oscuro = false, cols = [], sprNitido = [], sprBorroso = [], sprDestello = null, sprCortina = null;
  var copos = [], estallido = [], N = 0, proxDestello = 2, tAbrir = -1, auroraCols = [];

  function hex(h) { h = String(h || '').replace('#', ''); if (h.length < 6) h = h.replace(/./g, '$&$&'); var n = parseInt(h.slice(0, 6), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgba(h, a) { var c = hex(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mezcla(h, h2, k) { var a = hex(h), b = hex(h2), r = '#'; for (var i = 0; i < 3; i++) { var v = Math.round(a[i] + (b[i] - a[i]) * k); r += (v < 16 ? '0' : '') + v.toString(16); } return r; }
  function lum(h) { var c = hex(h); return (c[0] * .299 + c[1] * .587 + c[2] * .114) / 255; }
  function fondoOscuro() {
    if (cfg.fondo) return cfg.fondo === 'oscuro';
    for (var e = document.body; e && e.nodeType === 1; e = e.parentElement) {
      var m = (getComputedStyle(e).backgroundColor || '').match(/[\d.]+/g);
      if (m && m.length >= 3 && (m.length < 4 || +m[3] > .5)) return (m[0] * .299 + m[1] * .587 + m[2] * .114) < 110;
    }
    return false;
  }

  /* Un brazo del cristal (de centro hacia arriba), en unidades del radio r */
  function brazo(x, r, tipo) {
    x.moveTo(0, 0); x.lineTo(0, -r);
    if (tipo === 0) {        /* dendrita: tres pares de ramitas */
      x.moveTo(0, -r * .32); x.lineTo(-r * .2, -r * .5); x.moveTo(0, -r * .32); x.lineTo(r * .2, -r * .5);
      x.moveTo(0, -r * .56); x.lineTo(-r * .17, -r * .72); x.moveTo(0, -r * .56); x.lineTo(r * .17, -r * .72);
      x.moveTo(0, -r * .78); x.lineTo(-r * .1, -r * .88); x.moveTo(0, -r * .78); x.lineTo(r * .1, -r * .88);
    } else if (tipo === 1) { /* estrella de placas: una V grande a media altura */
      x.moveTo(-r * .26, -r * .78); x.lineTo(0, -r * .5); x.lineTo(r * .26, -r * .78);
      x.moveTo(-r * .14, -r * .42); x.lineTo(0, -r * .3); x.lineTo(r * .14, -r * .42);
    } else {                 /* aguja con punta de flecha */
      x.moveTo(-r * .16, -r * .82); x.lineTo(0, -r); x.lineTo(r * .16, -r * .82);
      x.moveTo(-r * .1, -r * .55); x.lineTo(0, -r * .45); x.lineTo(r * .1, -r * .55);
    }
  }
  function cristal(x, r, tipo) {
    x.beginPath();
    for (var k = 0; k < 6; k++) { x.save(); x.rotate(k * Math.PI / 3); brazo(x, r, tipo); x.restore(); }
    if (tipo === 2) {        /* hexágono central */
      for (var j = 0; j <= 6; j++) { var a = j * Math.PI / 3 + Math.PI / 6, px = Math.cos(a) * r * .24, py = Math.sin(a) * r * .24; if (j) x.lineTo(px, py); else x.moveTo(px, py); }
    }
  }
  /* Sprite nítido: halo suave (oscuro) o filo de color (claro) y el cristal encima */
  function nitido(col, tipo) {
    return api.sprite('nv-n' + col + tipo + (oscuro ? 'o' : 'c'), 48, function (x, s) {
      var c = s / 2, r = s * .4, g;
      if (oscuro) {
        g = x.createRadialGradient(c, c, 0, c, c, c);
        g.addColorStop(0, rgba(mezcla(col, '#ffffff', .6), .38)); g.addColorStop(.45, rgba(col, .12)); g.addColorStop(1, rgba(col, 0));
        x.fillStyle = g; x.fillRect(0, 0, s, s);
      }
      x.translate(c, c); x.lineCap = 'round'; x.lineJoin = 'round';
      cristal(x, r, tipo);
      if (!oscuro) { x.lineWidth = s * .075; x.strokeStyle = rgba(mezcla(col, '#1d3a66', .55), .55); x.stroke(); }
      x.lineWidth = s * (oscuro ? .045 : .04);
      x.strokeStyle = oscuro ? mezcla(col, '#ffffff', .72) : mezcla(col, '#ffffff', .35);
      x.stroke();
    });
  }
  /* Sprite borroso (fuera de foco): la sombra del cristal dibujado fuera del lienzo */
  function borroso(col, tipo) {
    return api.sprite('nv-b' + col + tipo + (oscuro ? 'o' : 'c'), 72, function (x, s) {
      var c = s / 2, r = s * .3, off = 2000, d = api.dpr || 1;
      x.translate(c - off, c); x.lineCap = 'round';
      x.shadowColor = oscuro ? rgba(mezcla(col, '#ffffff', .55), .95) : rgba(mezcla(col, '#2d5a94', .3), .8);
      x.shadowBlur = s * .09 * d; x.shadowOffsetX = off * d;
      cristal(x, r, tipo);
      x.lineWidth = s * .09; x.strokeStyle = '#000'; x.stroke();
      x.beginPath(); x.arc(0, 0, r * .3, 0, 6.2832); x.fillStyle = '#000'; x.fill();
    });
  }
  function destello() {
    return api.sprite('nv-d' + (oscuro ? 'o' : 'c'), 64, function (x, s) {
      var c = s / 2, g = x.createRadialGradient(c, c, 0, c, c, c * .5), plata = oscuro ? '#ffffff' : '#7f9fc8';
      g.addColorStop(0, rgba(plata, oscuro ? .95 : .6)); g.addColorStop(1, rgba(plata, 0));
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      x.beginPath();
      x.moveTo(c, 0); x.quadraticCurveTo(c + s * .04, c - s * .04, s, c); x.quadraticCurveTo(c + s * .04, c + s * .04, c, s);
      x.quadraticCurveTo(c - s * .04, c + s * .04, 0, c); x.quadraticCurveTo(c - s * .04, c - s * .04, c, 0);
      x.closePath(); x.fillStyle = oscuro ? '#ffffff' : '#dfe9f6'; x.fill();
      if (!oscuro) { x.lineWidth = s * .015; x.strokeStyle = 'rgba(70,100,150,.6)'; x.stroke(); }
    });
  }
  /* Columna de cortina de aurora: degradado vertical con bordes suaves */
  function cortina() {
    return api.sprite('nv-a' + (oscuro ? 'o' : 'c'), 128, function (x, s) {
      var gv = x.createLinearGradient(0, 0, 0, s);
      gv.addColorStop(0, 'rgba(255,255,255,0)'); gv.addColorStop(.25, 'rgba(255,255,255,.9)'); gv.addColorStop(.55, 'rgba(255,255,255,.55)'); gv.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gv; x.fillRect(0, 0, s, s);
      x.globalCompositeOperation = 'destination-in';
      var gh = x.createLinearGradient(0, 0, s, 0);
      gh.addColorStop(0, 'rgba(0,0,0,0)'); gh.addColorStop(.5, 'rgba(0,0,0,1)'); gh.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gh; x.fillRect(0, 0, s, s);
    });
  }
  function tenida(spr, col) {
    return api.sprite('nv-t' + col + (oscuro ? 'o' : 'c'), 128, function (x, s) {
      x.drawImage(spr, 0, 0, s, s);
      x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, s, s);
    });
  }
  function preparar() {
    oscuro = fondoOscuro();
    var c = (cfg.colores && cfg.colores.length) ? cfg.colores.slice(0, 4) : BASE.slice();
    /* en claro, que ningún copo quede casi blanco (no se vería) */
    cols = c.map(function (k) { var l = lum(k); return (!oscuro && l > .8) ? mezcla(k, '#5f86ba', .45) : (oscuro && l < .3) ? mezcla(k, '#ffffff', .6) : k; });
    sprNitido = []; sprBorroso = [];
    for (var i = 0; i < cols.length; i++) for (var t = 0; t < 3; t++) { sprNitido.push(nitido(cols[i], t)); sprBorroso.push(borroso(cols[i], t)); }
    sprDestello = destello();
    sprCortina = cortina();
    var lila = cols[1] || '#B9A7E0';
    auroraCols = [tenida(sprCortina, oscuro ? '#8CF5CF' : '#5FD3A8'), tenida(sprCortina, oscuro ? mezcla(lila, '#ffffff', .2) : mezcla(lila, '#6a4fb0', .25)), tenida(sprCortina, oscuro ? '#A6E3FF' : '#6FAEE0')];
  }

  /* capa: 0 lejos · 1 en medio · 2 cerca (borroso) */
  function nuevo(c, w, h, arriba) {
    var r = Math.random(), k = api.movil ? 1 : 1.25;
    c.capa = r < .42 ? 0 : (r < .88 ? 1 : 2);
    if (c.capa === 0) { c.tam = api.entre(7, 11) * k; c.vy = api.entre(14, 24); c.a = api.entre(.35, .6); }
    else if (c.capa === 1) { c.tam = api.entre(13, 22) * k; c.vy = api.entre(26, 42); c.a = api.entre(.6, .9); }
    else { c.tam = api.entre(34, 52) * k; c.vy = api.entre(48, 66); c.a = api.entre(.28, .45); }
    c.spr = ((Math.random() * sprNitido.length) | 0);
    c.x = api.entre(-20, w + 20);
    c.y = arriba ? api.entre(-h * .15, -c.tam) : api.entre(-c.tam, h);
    c.fase = api.entre(0, 6.283); c.fr = api.entre(.35, .8); c.amp = api.entre(10, 26) * (c.capa + 1) * .6;
    c.rot = api.entre(0, 6.283); c.vr = api.entre(-.5, .5) * (c.capa === 1 ? 1 : .4);
    c.brillo = -1;
  }
  function dib(ctx, spr, x, y, s, rot, a) {
    if (a <= .01) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    if (rot) {
      var cs = Math.cos(rot), sn = Math.sin(rot);
      ctx.setTransform(cs * api.dpr, sn * api.dpr, -sn * api.dpr, cs * api.dpr, x * api.dpr, y * api.dpr);
      ctx.drawImage(spr, -s / 2, -s / 2, s, s);
      ctx.setTransform(api.dpr, 0, 0, api.dpr, 0, 0);
    } else ctx.drawImage(spr, x - s / 2, y - s / 2, s, s);
  }

  return {
    iniciar: function (w, h) {
      preparar();
      var dens = cfg.densidad || 1, i;
      N = Math.max(12, Math.min(api.movil ? 44 : 70, Math.round((api.movil ? 40 : 62) * dens)));
      copos = []; for (i = 0; i < N; i++) { copos.push({}); nuevo(copos[i], w, h, false); }
      estallido = []; tAbrir = -1;
    },
    cuadro: function (ctx, dt, t, w, h) {
      var i, c, fe = api.factorScroll(.3), a, k, s, x, y;
      /* velo de aurora al abrir (detrás de los copos) */
      if (tAbrir >= 0) {
        tAbrir += dt;
        var ta = tAbrir, env = ta < 1 ? ta : (ta < 3 ? 1 : Math.max(0, 1 - (ta - 3) / 2.2));
        if (env > 0) {
          var cols2 = auroraCols, nC = api.movil ? 18 : 28, cw = w / nC * 2.4, alto = h * (api.movil ? .34 : .4);
          for (i = 0; i < nC; i++) {
            x = (i + .5) * w / nC;
            var ond = Math.sin(i * .55 + ta * 1.3) * .5 + Math.sin(i * .21 - ta * .7) * .5;
            y = -alto * .12 + ond * alto * .12;
            a = env * (oscuro ? .46 : .42) * (.55 + .45 * Math.sin(i * .9 + ta * 2.1));
            ctx.globalAlpha = a;
            ctx.drawImage(cols2[i % 3], x - cw / 2, y, cw, alto * (.8 + .25 * Math.sin(i * .7 + ta)));
          }
        } else tAbrir = -1;
      }
      /* copos que caen meciéndose */
      proxDestello -= dt;
      if (proxDestello <= 0) {
        proxDestello = api.entre(1.4, 3.2);
        c = copos[(Math.random() * copos.length) | 0];
        if (c && c.capa === 1 && c.y > h * .05 && c.y < h * .9) c.brillo = 0;
      }
      for (i = 0; i < copos.length; i++) {
        c = copos[i];
        c.y += c.vy * dt; c.fase += c.fr * dt; c.rot += c.vr * dt;
        x = c.x + Math.sin(c.fase) * c.amp;
        if (c.y - c.tam > h + 10) { nuevo(c, w, h, true); continue; }
        if (c.capa === 2) dib(ctx, sprBorroso[c.spr], x, c.y, c.tam * 1.5, c.rot, c.a * fe);
        else dib(ctx, sprNitido[c.spr], x, c.y, c.tam, c.rot, c.a * fe);
        if (c.brillo >= 0) {
          c.brillo += dt; k = c.brillo / .7;
          if (k >= 1) c.brillo = -1;
          else { s = c.tam * (1.2 + 1.3 * Math.sin(k * Math.PI)); dib(ctx, sprDestello, x, c.y, s, k * 1.2, Math.sin(k * Math.PI) * .95 * fe); }
        }
      }
      /* estallido de copos al abrir: salen del centro, frenan y caen */
      for (i = estallido.length - 1; i >= 0; i--) {
        c = estallido[i]; c.vida += dt;
        if (c.vida >= c.dur) { estallido.splice(i, 1); continue; }
        k = Math.exp(-2.6 * dt);
        c.vx *= k; c.vy = c.vy * k + 40 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
        a = Math.min(1, c.vida / .15) * Math.min(1, (c.dur - c.vida) / .8);
        dib(ctx, c.capa === 2 ? sprBorroso[c.spr] : sprNitido[c.spr], c.x + Math.sin(c.vida * 2 + c.fase) * 8, c.y, c.capa === 2 ? c.tam * 1.5 : c.tam, c.rot, a * c.a);
        if (c.chispa && c.vida < .9) dib(ctx, sprDestello, c.x, c.y, c.tam * 1.6, c.vida * 2, (1 - c.vida / .9) * .9);
      }
      ctx.globalAlpha = 1;
    },
    redimensionar: function (w, h) {
      preparar();
      for (var i = 0; i < copos.length; i++) nuevo(copos[i], w, h, false);
    },
    evento: function (n) {
      if (n !== 'abrir') return;
      var w = api.ancho(), h = api.alto(), cx = w / 2, cy = h * .45, n2 = api.movil ? 30 : 46, i, ang, v, c;
      tAbrir = 0;
      for (i = 0; i < n2; i++) {
        c = {}; nuevo(c, w, h, false);
        ang = api.entre(0, 6.283); v = api.entre(160, api.movil ? 460 : 620);
        c.x = cx + Math.cos(ang) * 10; c.y = cy + Math.sin(ang) * 10; c.vx = Math.cos(ang) * v; c.vy = Math.sin(ang) * v;
        c.vida = 0; c.dur = api.entre(2.2, 3.4); c.a = Math.min(1, c.a + .2); c.vr = api.entre(-2, 2); c.chispa = i % 4 === 0;
        estallido.push(c);
      }
    }
  };
});
