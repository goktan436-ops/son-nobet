// Nükleer santral: çarpışma ve mermi engeli (hem oyun hem sunucu okur)
(function (kok) {
  const V = typeof module !== 'undefined' ? require('./santral-veri') : kok.SANTRAL_VERI;
  const ham = atob(V.duvar), bayt = new Uint8Array(ham.length);
  for (let i = 0; i < ham.length; i++) bayt[i] = ham.charCodeAt(i);
  const d16 = new Int16Array(bayt.buffer), duvar = [], izgara = new Map(), K = 8;
  for (let i = 0; i < d16.length; i += 5) {
    const s = [d16[i] / 100 + V.x, d16[i + 1] / 100 + V.z, d16[i + 2] / 100 + V.x, d16[i + 3] / 100 + V.z, d16[i + 4] / 100];
    duvar.push(s);
    for (let a = Math.floor((Math.min(s[0], s[2]) - 1) / K); a <= Math.floor((Math.max(s[0], s[2]) + 1) / K); a++)
      for (let b = Math.floor((Math.min(s[1], s[3]) - 1) / K); b <= Math.floor((Math.max(s[1], s[3]) + 1) / K); b++) {
        const k = a + ',' + b; if (!izgara.has(k)) izgara.set(k, []); izgara.get(k).push(s);
      }
  }
  const icinde = (x, z, pay = 0) => Math.abs(x - V.x) < V.hx + pay && Math.abs(z - V.z) < V.hz + pay;
  // ayakY: oyuncunun ayak yüksekliği (duvarın üstünden uçulabilir)
  function carp(x, z, r, ayakY) {
    if (!icinde(x, z, 2)) return false;
    for (const [ax, az, bx, bz, ust] of izgara.get(Math.floor(x / K) + ',' + Math.floor(z / K)) || []) {
      if (ayakY > ust - .2) continue;
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) return true;
    }
    return false;
  }
  function isin(bas, d, en) {
    if (!icinde(bas.x, bas.z, en)) return en;
    for (const [ax, az, bx, bz, ust] of duvar) {
      const ex = bx - ax, ez = bz - az, p = d.x * ez - d.z * ex; if (Math.abs(p) < 1e-9) continue;
      const wx = ax - bas.x, wz = az - bas.z, t = (wx * ez - wz * ex) / p; if (t <= 0 || t >= en) continue;
      const u = (wx * d.z - wz * d.x) / p; if (u < 0 || u > 1) continue;
      const y = bas.y + d.y * t; if (y >= 0 && y <= ust) en = t;
    }
    return en;
  }
  const sandik = V.sandik.map(([x, z]) => [+(x + V.x).toFixed(1), +(z + V.z).toFixed(1)]);
  const E = { x: V.x, z: V.z, hx: V.hx, hz: V.hz, mesh: V.mesh, sandik, icinde, carp, isin };
  if (typeof module !== 'undefined') module.exports = E; else kok.SANTRAL = E;
})(this);
