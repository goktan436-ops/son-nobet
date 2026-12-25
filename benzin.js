// Yol kenarı benzinlikleri: hem oyun hem sunucu okur. Yerel +x yola bakar.
(function (kok) {
  const DUVAR = [[-12, -8.35, -11.6, 9.05], [-12, -8.35, .2, -8], [-12, 8.75, .2, 9.05], [-.25, -8.35, .15, -1.5], [-.25, 2.45, .15, 9.05]]; // ön duvarda kapı boşluğu
  const NOKTA = [[-2.5, -6], [-2.5, 6.5], [-6.4, 1.7], [-9.8, -2.2], [-6, -6.8], [-2.3, 1.6]]; // sandık yerleri
  const dunya = (s, lx, lz) => [s[0] + lx * Math.cos(s[2]) + lz * Math.sin(s[2]), s[1] - lx * Math.sin(s[2]) + lz * Math.cos(s[2])];
  const yerel = (s, x, z) => { const dx = x - s[0], dz = z - s[1], c = Math.cos(s[2]), n = Math.sin(s[2]); return [dx * c - dz * n, dx * n + dz * c]; };
  const yakin = (l, x, z, u) => l.some(s => Math.hypot(x - s[0], z - s[1]) < u);
  function carp(l, x, z, r) {
    for (const s of l) {
      if (Math.abs(x - s[0]) > 20 || Math.abs(z - s[1]) > 20) continue;
      const [lx, lz] = yerel(s, x, z);
      for (const b of DUVAR) if (lx > b[0] - r && lx < b[2] + r && lz > b[1] - r && lz < b[3] + r) return true;
    }
    return false;
  }
  // ışının duvara çarptığı uzaklık
  function isin(l, bas, d, en) {
    for (const s of l) {
      if (Math.hypot(s[0] - bas.x, s[1] - bas.z) > en + 22) continue;
      const [ox, oz] = yerel(s, bas.x, bas.z), c = Math.cos(s[2]), n = Math.sin(s[2]), vx = d.x * c - d.z * n, vz = d.x * n + d.z * c;
      for (const b of DUVAR) {
        let t0 = 0, t1 = en;
        for (const [o, v, a, z] of [[ox, vx, b[0], b[2]], [oz, vz, b[1], b[3]], [bas.y, d.y, 0, 5.4]]) {
          if (Math.abs(v) < 1e-9) { if (o < a || o > z) t1 = -1; continue; }
          let p = (a - o) / v, q = (z - o) / v; if (p > q) [p, q] = [q, p];
          t0 = Math.max(t0, p); t1 = Math.min(t1, q);
        }
        if (t0 <= t1 && t0 < en) en = t0;
      }
    }
    return en;
  }
  const E = { DUVAR, NOKTA, dunya, yerel, yakin, carp, isin };
  if (typeof module !== 'undefined') module.exports = E; else kok.EV = E;
})(this);
