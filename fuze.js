// FIM-92 Stinger sunucu mantığı: füze üretimi, güdümlü uçuş, patlama
module.exports = c => {
  const C = require('./craft'), ucan = new Map(); let son = 0;
  const sayi = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
  const birim = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  function istek(p, m) {
    if (p.olu) return;
    const now = Date.now(), k = c.kasa(p.s);
    if (m.a === 'craft') {
      if (now - (p.craftT || 0) < 250) return; p.craftT = now;
      if ((k.fuze || 0) >= C.FUZE_EN) return c.uyar(p, 'En fazla ' + C.FUZE_EN + ' füze taşıyabilirsin');
      if (!c.yeter(p, C.FUZE)) return c.uyar(p, 'Kaynak yetmiyor');
      k.fuze = (k.fuze || 0) + 1; c.kirlet(); c.harca(p, C.FUZE); c.envYolla(p);
    } else if (m.a === 'at') {
      if (p.el || !c.silahVar(p) || !sayi(m.o) || !sayi(m.d) || now - (p.fuzeT || 0) < 3500) return;
      if (Math.hypot(m.o[0] - p.x, m.o[1] - p.y, m.o[2] - p.z) > 5) return;
      if (!p.hile.mermi) { if (!(k.fuze > 0)) return c.uyar(p, 'Füzen yok: craft menüsünden üret'); k.fuze--; c.kirlet(); c.envYolla(p); }
      p.fuzeT = now; p.koruma = 0;
      const f = { n: ++son, sahip: p, x: m.o[0], y: m.o[1], z: m.o[2], d: birim(m.d), aim: birim(m.d), h: m.h | 0, t: 0, an: now };
      ucan.set(f.n, f);
      c.herkese({ t: 'fuzeat', n: f.n, id: p.id, o: m.o, d: f.d, h: f.h });
      const q = f.h < 0 ? (c.hava(f.h) || {}).p : c.oyuncular.get(f.h); if (q) c.uyar(q, '⚠ Füze sana kilitlendi!');
    } else if (m.a === 'yon' && sayi(m.d)) {
      for (const f of ucan.values()) if (f.sahip === p) f.aim = birim(m.d);
    }
  }
  setInterval(() => {
    const now = Date.now();
    for (const f of ucan.values()) {
      const dt = Math.min(.1, (now - f.an) / 1000); f.an = now; f.t += dt;
      const hiz = Math.min(115, 35 + f.t * 90), q = c.oyuncular.get(f.h), av = f.h < 0 ? c.hava(f.h) : null;
      let hedef = null, bitti = f.t > 9;
      if (f.t > .25) { // motor ateşlenince güdüm başlar
        let n;
        if (av) n = [av.x - f.x, av.y - f.y, av.z - f.z];
        else if (q && !q.olu) n = [q.x - f.x, q.y - .7 - f.y, q.z - f.z];
        else { const s = f.sahip, u = Math.hypot(f.x - s.x, f.z - s.z) + 40; n = [s.x + f.aim[0] * u - f.x, s.y + f.aim[1] * u - f.y, s.z + f.aim[2] * u - f.z]; }
        if (q && !q.olu && Math.hypot(...n) < 3.5) { hedef = q; bitti = true; }
        if (av && Math.hypot(...n) < 5) bitti = true;
        n = birim(n);
        const aci = Math.acos(Math.max(-1, Math.min(1, n[0] * f.d[0] + n[1] * f.d[1] + n[2] * f.d[2]))), o = aci > 0 ? Math.min(1, 2.4 * dt / aci) : 1;
        f.d = birim(f.d.map((v, i) => v + (n[i] - v) * o));
      }
      if (!bitti) {
        const yol = hiz * dt, carp = c.isin(f.sahip, { x: f.x, y: f.y, z: f.z }, { x: f.d[0], y: f.d[1], z: f.d[2] }, yol), git = Math.min(yol, carp.m);
        f.x += f.d[0] * git; f.y += f.d[1] * git; f.z += f.d[2] * git;
        if (carp.m < yol) { bitti = true; hedef = carp.hedef; }
      }
      const yer = [+f.x.toFixed(2), +f.y.toFixed(2), +f.z.toFixed(2)];
      if (bitti) {
        ucan.delete(f.n); c.herkese({ t: 'fuzepat', n: f.n, p: yer });
        c.patlama(f.sahip, f.x, f.y, f.z, 10, 220, 120, hedef, 'Stinger'); c.topHasar(f.x, f.z, 10, 120);
      } else c.herkese({ t: 'fuzek', n: f.n, p: yer, v: f.d.map(v => +(v * hiz).toFixed(1)) });
    }
  }, 66);
  return { istek };
};
