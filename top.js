// Flak 88 sunucu mantığı: koyma, binme, ateş, patlama
const T = require('./top-ortak');
module.exports = c => {
  const toplar = new Map(), mermiler = []; let son = 0;
  const sayi = Number.isFinite;
  const liste = () => [...toplar.values()].map(q => [q.id, q.x, q.z, q.yaw, q.pit, q.kim || 0, q.dolu ? 1 : 0]);
  const yay = () => c.herkese({ t: 'toplar', l: liste() });
  function birak(p) { for (const q of toplar.values()) if (q.kim === p.id) { q.kim = 0; yay(); } }
  function patlat(sahip, x, y, z, hedef) {
    c.herkese({ t: 'topp', p: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)] });
    c.patlama(sahip, x, y, z, T.CAP, T.HASAR, T.DUVAR, hedef);
    hasar(x, z, T.CAP, T.DUVAR);
  }
  // patlamalar topları da yıkar
  function hasar(x, z, cap, h) {
    let degisti = false;
    for (const q of [...toplar.values()]) {
      const u = Math.hypot(q.x - x, q.z - z); if (u > cap * .6) continue;
      q.can -= Math.round(h * (1 - .7 * u / (cap * .6))); c.kirlet();
      if (q.can <= 0) { toplar.delete(q.id); degisti = true; c.herkese({ t: 'topp', p: [q.x, 1, q.z] }); }
    }
    if (degisti) yay();
  }
  function istek(p, m) {
    if (p.olu) return;
    const now = Date.now(), k = c.kasa(p.s), q = toplar.get(m.id), yakin = u => q && Math.hypot(q.x - p.x, q.z - p.z) < u && p.y < 5;
    if (m.a === 'craft') {
      if (now - (p.craftT || 0) < 250) return; p.craftT = now;
      if ((k.top || 0) >= 3) return c.uyar(p, 'En fazla 3 top taşıyabilirsin');
      if (!c.yeter(p, T.UCRET)) return c.uyar(p, 'Kaynak yetmiyor');
      k.top = (k.top || 0) + 1; c.kirlet(); c.harca(p, T.UCRET); c.envYolla(p);
    } else if (m.a === 'mermi') {
      if (now - (p.craftT || 0) < 250) return; p.craftT = now;
      if ((k.mermi || 0) >= T.MERMI_EN) return c.uyar(p, 'En fazla ' + T.MERMI_EN + ' top mermisi taşıyabilirsin');
      if (!c.yeter(p, T.MERMI)) return c.uyar(p, 'Kaynak yetmiyor');
      k.mermi = (k.mermi || 0) + 1; c.kirlet(); c.harca(p, T.MERMI); c.envYolla(p);
    } else if (m.a === 'doldur') {
      if (!yakin(6) || q.kim || q.dolu) return;
      if (!p.hile.mermi) { if (!(k.mermi > 0)) return c.uyar(p, 'Top mermisi yok: craft menüsünden üret'); k.mermi--; c.envYolla(p); }
      q.dolu = true; q.hazirAn = now + T.YUKLEME; c.kirlet(); c.herkese({ t: 'topdoldur', id: q.id }); yay();
    } else if (m.a === 'hile') {
      if (!p.yetki) return;
      k.mermi = T.MERMI_EN; k.top = Math.min(3, (k.top || 0) + 1); c.kirlet(); c.envYolla(p);
    } else if (m.a === 'koy') {
      if (!(k.top > 0) || ![m.x, m.z, m.yaw].every(sayi) || Math.hypot(m.x - p.x, m.z - p.z) > 7 || p.y > 4) return;
      if (toplar.size >= 30 || [...toplar.values()].filter(t => t.s === p.s).length >= 3) return c.uyar(p, 'Daha fazla top koyamazsın');
      if (!c.uygun(m.x, m.z) || [...toplar.values()].some(t => Math.hypot(t.x - m.x, t.z - m.z) < 7)) return c.uyar(p, 'Buraya top konulamaz');
      k.top--; const t = { id: ++son, x: +m.x.toFixed(1), z: +m.z.toFixed(1), yaw: +m.yaw.toFixed(3), pit: 0, s: p.s, can: T.CAN, kim: 0, atis: 0 };
      toplar.set(t.id, t); c.kirlet(); c.envYolla(p); yay();
    } else if (m.a === 'topla') {
      if (!yakin(6) || q.kim || (q.s !== p.s && p.yetki !== 'admin') || (k.top || 0) >= 3) return;
      toplar.delete(q.id); k.top = (k.top || 0) + 1; c.kirlet(); c.envYolla(p); yay();
    } else if (m.a === 'bin') {
      if (!yakin(6) || q.kim || p.el) return;
      birak(p); q.kim = p.id; yay();
    } else if (m.a === 'in') birak(p);
    else if (m.a === 'nisan' || m.a === 'ates') {
      if (!q || q.kim !== p.id || !yakin(7) || ![m.yaw, m.pit].every(sayi)) return;
      q.yaw = +m.yaw.toFixed(3); q.pit = +Math.max(T.PIT_AZ, Math.min(T.PIT_COK, m.pit)).toFixed(3);
      if (m.a === 'nisan') { for (const o of c.oyuncular.values()) if (o !== p) c.gonder(o.ws, { t: 'topyon', id: q.id, yaw: q.yaw, pit: q.pit }); return; }
      if (now - q.atis < 800) return;
      if (!p.hile.mermi && (!q.dolu || now < (q.hazirAn || 0) - 200)) return c.uyar(p, 'Top boş: in, ✋ ile mermi yükle');
      const d0 = T.yon(q.yaw, q.pit), o = [q.x + d0[0] * T.NAMLU, T.PIVOT + d0[1] * T.NAMLU, q.z + d0[2] * T.NAMLU];
      let d = d0; // istemcinin nişangâh düzeltmesi, namludan en fazla birkaç derece sapabilir
      if (Array.isArray(m.d) && m.d.length === 3 && m.d.every(sayi)) { const l = Math.hypot(...m.d); if (l > .5 && (m.d[0] * d0[0] + m.d[1] * d0[1] + m.d[2] * d0[2]) / l > .97) d = m.d.map(v => v / l); }
      q.atis = now; q.dolu = false; p.koruma = 0; yay();
      mermiler.push({ sahip: p, x: o[0], y: o[1], z: o[2], v: d.map(v => v * T.HIZ), t: 0, an: now });
      c.herkese({ t: 'topates', id: q.id, yaw: q.yaw, pit: q.pit, o, d });
    }
  }
  setInterval(() => {
    const now = Date.now();
    for (const q of toplar.values()) if (q.kim) { const p = c.oyuncular.get(q.kim); if (!p || p.olu) { q.kim = 0; yay(); } }
    for (let i = mermiler.length - 1; i >= 0; i--) {
      const r = mermiler[i]; let kalan = Math.min(.25, (now - r.an) / 1000), bitti = false, hedef = null; r.an = now;
      while (kalan > 0 && !bitti) {
        const dt = Math.min(.017, kalan); kalan -= dt; r.t += dt; r.v[1] -= T.G * dt;
        const l = Math.hypot(...r.v), d = { x: r.v[0] / l, y: r.v[1] / l, z: r.v[2] / l }, yol = l * dt;
        const carp = c.isin(r.sahip, { x: r.x, y: r.y, z: r.z }, d, yol);
        hedef = carp.hedef; bitti = carp.m < yol; const git = bitti ? carp.m : yol;
        r.x += d.x * git; r.y += d.y * git; r.z += d.z * git;
        if (r.t > 8) bitti = true;
      }
      if (bitti) { mermiler.splice(i, 1); patlat(r.sahip, r.x, r.y, r.z, hedef); }
    }
  }, 33);
  return {
    istek, liste, hasar, birak,
    kayit: () => [...toplar.values()].map(q => ({ ...q, kim: 0, atis: 0 })),
    yukle: l => { for (const q of l || []) { toplar.set(q.id, q); son = Math.max(son, q.id); } },
    temizle: () => { toplar.clear(); mermiler.length = 0; yay(); }
  };
};
