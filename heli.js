// AH-64D Apache ve test alanı sunucu mantığı: binme, uçuş denetimi, Hydra roketleri, hasar, yapay hedefler
module.exports = c => {
  const CAN = 1000, ROKET = 38, T = c.test;
  const heliler = new Map(), roketler = new Map(); let son = 0, rn = 0;
  const sayi = a => Array.isArray(a) && a.length && a.every(Number.isFinite);
  const yv = v => +v.toFixed(2);
  const ekle = (x, z, tur) => { const h = { id: ++son, tur, ev: [x, z], x, y: 0, z, yaw: 0, pit: 0, rol: 0, can: CAN, kim: 0, roket: ROKET, an: Date.now(), t: 0 }; heliler.set(h.id, h); return h; };
  for (const [x, z] of c.pistler) ekle(x, z, 'pist');
  ekle(T.x, T.z - 17, 'test');
  // yapay hedefler: yalnızca test alanında biri varken uçarlar
  const ai = ekle(T.x, T.z, 'ai'); ai.kim = -1;
  const v1 = { id: -1, x: T.x, y: 50, z: T.z, yaw: 0, a: 2, olu: 0, var: false };
  const testciler = () => [...c.oyuncular.values()].filter(p => p.test);
  const liste = () => [...heliler.values()].filter(h => !h.olu).map(h => [h.id, yv(h.x), yv(h.y), yv(h.z), yv(h.yaw), yv(h.pit), yv(h.rol), h.kim, h.can, h.tur === 'ai' || h.tur === 'test' ? 1 : 0]);
  function in_(p, zorla) {
    const h = heliler.get(p.heli); p.heli = 0; if (!h) return;
    h.kim = 0;
    if (!zorla && !p.olu) { p.x = h.x + Math.cos(h.yaw) * 4; p.z = h.z - Math.sin(h.yaw) * 4; p.y = 1.65; p.sira++; c.gonder(p.ws, { t: 'duzelt', x: p.x, y: p.y, z: p.z, sira: p.sira }); }
  }
  function dus(h, vuran) {
    h.olu = Date.now(); h.can = 0;
    c.herkese({ t: 'helidus', id: h.id, p: [yv(h.x), yv(h.y + 2), yv(h.z)] });
    const p = c.oyuncular.get(h.kim);
    if (p) { p.heli = 0; c.oldur(vuran || p, p, 'Helikopter düştü'); }
    h.kim = h.tur === 'ai' ? -1 : 0;
  }
  function hasarVer(h, n, vuran) {
    if (h.olu || n <= 0) return;
    if (vuran && vuran !== c.oyuncular.get(h.kim)) c.gonder(vuran.ws, { t: 'isabet', hasar: Math.round(n) });
    h.can = Math.max(0, Math.round(h.can - n)); if (!h.can) dus(h, vuran);
  }
  function v1Vur(vuran) {
    if (!v1.var || v1.olu) return;
    v1.olu = Date.now(); v1.var = false;
    for (const p of testciler()) c.gonder(p.ws, { t: 'v1p', id: -1, x: yv(v1.x), y: yv(v1.y), z: yv(v1.z) });
    if (vuran) c.uyar(vuran, '🎯 V-1 vuruldu!');
  }
  // güdüm hedefi: h<0 helikopter, h<=-100000 kumandalı V-1
  function hedef(n) {
    if (n <= -99999) { if (n === -99999) return v1.var ? v1 : null; const b = c.bombalar.get(-n - 100000); return b ? { x: b.x, y: b.y, z: b.z, p: b.p } : null; }
    const h = heliler.get(-n); return h && !h.olu ? { x: h.x, y: h.y + 2.2, z: h.z, p: c.oyuncular.get(h.kim) } : null;
  }
  const havalar = sahip => {
    const l = [];
    for (const h of heliler.values()) if (!h.olu && !(sahip && sahip.heli === h.id)) l.push({ x: h.x, y: h.y + 2.2, z: h.z, r: 3.2, h });
    for (const [id, b] of c.bombalar) if (!sahip || id !== sahip.id) l.push({ x: b.x, y: b.y, z: b.z, r: 2.4, bomba: id });
    if (v1.var) l.push({ x: v1.x, y: v1.y, z: v1.z, r: 3, ai: true });
    return l;
  };
  // ışın-küre çarpışması
  function isin(sahip, bas, d, en) {
    for (const s of havalar(sahip)) {
      const ox = s.x - bas.x, oy = s.y - bas.y, oz = s.z - bas.z, t = ox * d.x + oy * d.y + oz * d.z; if (t < 0) continue;
      const u2 = ox * ox + oy * oy + oz * oz - t * t; if (u2 > s.r * s.r) continue;
      const g = Math.max(0, t - Math.sqrt(s.r * s.r - u2)); if (g < en) en = g;
    }
    return en;
  }
  function patlama(sahip, x, y, z, cap, hasar, ad) {
    for (const s of havalar(null)) {
      const u = Math.max(0, Math.hypot(s.x - x, s.y - y, s.z - z) - s.r - 1); if (u > cap) continue;
      const k = 1 - .7 * u / cap;
      if (s.h) { if (sahip && sahip.heli === s.h.id) continue; hasarVer(s.h, (ad === 'Stinger' ? 700 : ad === 'Flak 88' ? 650 : ad === 'Hydra' ? 90 : hasar * 1.8) * k, sahip); }
      else if (s.ai) v1Vur(sahip);
      else c.v1Patla(s.bomba);
    }
  }
  function istek(p, m) {
    if (p.olu) return;
    const now = Date.now();
    if (m.a === 'bin') {
      const h = heliler.get(m.id); if (!h || h.olu || h.kim || p.el || p.heli || Math.hypot(h.x - p.x, h.z - p.z) > 11.5 || h.y > 2 || p.y > 4) return;
      h.kim = p.id; h.an = now; p.heli = h.id; p.koruma = 0; c.gonder(p.ws, { t: 'helibin', id: h.id, roket: h.roket });
    } else if (m.a === 'cagir') {
      if (!p.yetki || heliler.size > 12) return;
      ekle(Math.max(-c.S, Math.min(c.S, p.x - Math.sin(p.yaw) * 14)), Math.max(-c.S, Math.min(c.S, p.z - Math.cos(p.yaw) * 14)), 'cagri');
    } else {
      const h = heliler.get(p.heli); if (!h || h.kim !== p.id) return;
      if (m.a === 'in') { if (h.y > 2.5) return c.uyar(p, 'Önce yere in'); in_(p); }
      else if (m.a === 'yon' && sayi(m.v) && m.v.length === 6) {
        const dt = Math.min(1, (now - h.an) / 1000); h.an = now;
        const [x, y, z, yaw, pit, rol] = m.v;
        if (Math.hypot(x - h.x, z - h.z, y - h.y) > 100 * dt + 12 || Math.abs(x) > c.S || Math.abs(z) > c.S || y < 0 || y > 160) return c.gonder(p.ws, { t: 'helibin', id: h.id, roket: h.roket });
        Object.assign(h, { x, y, z, yaw, pit, rol }); p.x = x; p.z = z; p.y = y + 1.65;
      } else if (m.a === 'sert' && Number.isFinite(m.hiz)) hasarVer(h, Math.min(1000, Math.max(0, m.hiz - 6) * 70));
      else if (m.a === 'roket' && sayi(m.o) && sayi(m.d)) {
        if (now - (h.rT || 0) < 130 || (h.roket <= 0 && !p.hile.mermi) || Math.hypot(m.o[0] - h.x, m.o[1] - h.y, m.o[2] - h.z) > 14) return;
        h.rT = now; if (!p.hile.mermi) h.roket--;
        const l = Math.hypot(...m.d) || 1, r = { n: ++rn, p, x: m.o[0], y: m.o[1], z: m.o[2], v: m.d.map(a => a / l * 130), t: 0, an: now };
        roketler.set(r.n, r); c.herkese({ t: 'heliroket', n: r.n, o: m.o, v: r.v.map(yv), k: h.roket });
      }
    }
  }
  setInterval(() => {
    const now = Date.now();
    for (const r of roketler.values()) {
      let kalan = Math.min(.2, (now - r.an) / 1000), bitti = false, vurulan = null; r.an = now;
      while (kalan > 0 && !bitti) {
        const dt = Math.min(.02, kalan); kalan -= dt; r.t += dt; r.v[1] -= 4 * dt;
        const l = Math.hypot(...r.v), d = { x: r.v[0] / l, y: r.v[1] / l, z: r.v[2] / l }, yol = l * dt;
        const carp = c.isin(r.p, { x: r.x, y: r.y, z: r.z }, d, yol), git = Math.min(yol, carp.m);
        r.x += d.x * git; r.y += d.y * git; r.z += d.z * git; vurulan = carp.hedef; bitti = carp.m < yol || r.t > 6;
      }
      if (bitti) { roketler.delete(r.n); c.herkese({ t: 'helipat', n: r.n, p: [yv(r.x), yv(r.y), yv(r.z)] }); c.patlama(r.p, r.x, r.y, r.z, 7, 90, 150, vurulan, 'Hydra'); }
    }
  }, 40);
  let an = Date.now(), tur = 0;
  setInterval(() => {
    const now = Date.now(), dt = Math.min(.3, (now - an) / 1000); an = now; tur++;
    const tl = testciler();
    for (const p of c.oyuncular.values()) if (p.heli) { const h = heliler.get(p.heli); if (!h || p.olu) in_(p, true); }
    for (const h of heliler.values()) {
      if (h.olu) {
        if (now - h.olu < (h.tur === 'ai' || h.tur === 'test' ? 10000 : 180000)) continue;
        if (h.tur === 'cagri') { heliler.delete(h.id); continue; }
        Object.assign(h, { olu: 0, can: CAN, roket: ROKET, x: h.ev[0], y: 0, z: h.ev[1], pit: 0, rol: 0 });
      }
      if (h.tur === 'ai') {
        if (!tl.length) continue;
        h.t += dt * .22; h.x = T.x + Math.cos(h.t) * 90; h.z = T.z + Math.sin(h.t) * 90; h.y = 28 + Math.sin(h.t * 3) * 7;
        h.yaw = Math.atan2(Math.sin(h.t), -Math.cos(h.t)); h.pit = -.12; h.rol = .22;
      } else if (h.kim && !c.oyuncular.has(h.kim)) h.kim = 0;
      else if (!h.kim && h.y > 0) { // pilotsuz kalan helikopter düşer
        h.dus = (h.dus || 0) + 9.8 * dt; h.y -= h.dus * dt; h.rol += dt * .5;
        if (h.y <= 0) { h.y = 0; h.rol = 0; h.pit = 0; const v = h.dus; h.dus = 0; hasarVer(h, Math.max(0, v - 6) * 70); }
      } else { h.dus = 0; if (!h.kim && h.y <= 0 && h.roket < ROKET && tur % 5 === 0) h.roket++; }
      const p = h.kim > 0 && c.oyuncular.get(h.kim);
      if (p && h.y < 1 && h.roket < ROKET && tur % 3 === 0) { h.roket++; c.gonder(p.ws, { t: 'helidolum', k: h.roket }); }
    }
    if (tl.length) {
      if (v1.olu && now - v1.olu > 7000) v1.olu = 0;
      if (!v1.olu) {
        v1.var = true; v1.a += dt * .3; v1.x = T.x + Math.cos(v1.a) * 140; v1.z = T.z + Math.sin(v1.a) * 140; v1.y = 48; v1.yaw = Math.atan2(Math.sin(v1.a), -Math.cos(v1.a));
        for (const p of tl) c.gonder(p.ws, { t: 'v1d', id: -1, x: yv(v1.x), y: v1.y, z: yv(v1.z), yaw: yv(v1.yaw), pit: 0, hiz: 42 });
      }
    } else v1.var = false;
    const ucan = [...heliler.values()].some(h => h.kim > 0 || h.y > 0) || tl.length;
    if (ucan || tur % 10 === 0) c.herkese({ t: 'heliler', l: liste() });
  }, 100);
  return { istek, liste, isin, patlama, hedef, birak: p => in_(p, true) };
};
