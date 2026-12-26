// Oyundaki dünya üretiminin aynısı: yollar, ağaçlar, variller.
// İstemcide (public/index.html) harita kodunu değiştirirsen burayı da değiştir.
const S = 2000, VR = 0.42, VH = 1.15;
const YOLLAR = [[], [], []];
for (let t = -S; t <= S; t += 10) {
  YOLLAR[0].push([Math.sin(t * .0031) * 330 + Math.sin(t * .011) * 45 + 14, t]);
  YOLLAR[1].push([t, Math.sin(t * .0026 + 1) * 420 - 260]);
  YOLLAR[2].push([t, t * .35 + Math.sin(t * .004) * 260 + 750]);
}
let tohum = 11; const rnd = () => (tohum = (tohum * 16807) % 2147483647) / 2147483647;
const agaclar = [], izgara = new Map();
const yolda = (x, z) => YOLLAR.some(yol => [yol[0], yol[yol.length - 1]].some(u => Math.hypot(x - u[0], z - u[1]) < 150)
  || yol.some(q => Math.abs(x - q[0]) < 30 && Math.abs(z - q[1]) < 30 && Math.hypot(x - q[0], z - q[1]) < 30));
const anahtar = (x, z) => Math.floor(x / 10) + ',' + Math.floor(z / 10);
for (let i = 0; i < 8000 && agaclar.length < 1800; i++) {
  const mx = (rnd() * 2 - 1) * S, mz = (rnd() * 2 - 1) * S, adet = 1 + (rnd() * 3 | 0);
  for (let n = 0; n < adet; n++) {
    const x = mx + (n ? (rnd() - .5) * 50 : 0), z = mz + (n ? (rnd() - .5) * 50 : 0);
    if (Math.abs(x) > S - 4 || Math.abs(z) > S - 4 || Math.hypot(x, z) < 20 || yolda(x, z)) continue;
    let dolu = false;
    for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) for (const t of izgara.get(anahtar(x + a * 10, z + b * 10)) || []) if (Math.hypot(t.x - x, t.z - z) < 14) dolu = true;
    if (dolu) continue;
    const t = { x, z, b: .8 + rnd() * .65, don: rnd() * 6.283, tur: rnd() < .5 ? 0 : 1 }; agaclar.push(t);
    const k = anahtar(x, z); if (!izgara.has(k)) izgara.set(k, []); izgara.get(k).push(t);
  }
}
// santralin yerindeki ağaçlar kaldırılır (istemciyle aynı kural)
const SN = require('./santral');
for (let i = agaclar.length - 1; i >= 0; i--) if (SN.icinde(agaclar[i].x, agaclar[i].z, 6)) agaclar.splice(i, 1);
for (const l of izgara.values()) for (let i = l.length - 1; i >= 0; i--) if (SN.icinde(l[i].x, l[i].z, 6)) l.splice(i, 1);
const variller = [];
{
  const rast = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  let n = 0;
  YOLLAR.forEach((yol, r) => {
    let yolBoyu = 0, sonraki = 30 + r * 11;
    for (let i = 1; i < yol.length; i++) {
      const a = yol[i - 1], b = yol[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); yolBoyu += L;
      if (yolBoyu < sonraki) continue;
      sonraki += 70 + rast(++n) * 70;
      const yan = rast(n + .5) < .5 ? -9.4 : 9.4, adet = 1 + (rast(n + .25) * 2.4 | 0);
      for (let j = 0; j < adet; j++) {
        const x = b[0] - dz / L * yan + dx / L * j * .95, z = b[1] + dx / L * yan + dz / L * j * .95;
        if (Math.abs(x) > S - 2 || Math.abs(z) > S - 2 || YOLLAR.some((d, k) => k != r && d.some(q => Math.hypot(x - q[0], z - q[1]) < 12))) continue;
        variller.push({ x, z, can: 3, kirik: false });
      }
    }
  });
}
// ışının ağaç gövdesine çarptığı uzaklık
function agacaCarpma(bas, d, enUzak) {
  const yatay = d.x * d.x + d.z * d.z; if (yatay < 1e-6) return enUzak;
  for (const t of agaclar) {
    const ex = t.x - bas.x, ez = t.z - bas.z, u = (ex * d.x + ez * d.z) / yatay; if (u < 0 || u > enUzak + 1) continue;
    const sapma = Math.hypot(ex - d.x * u, ez - d.z * u), r = .24 * t.b; if (sapma > r) continue;
    const m = u - Math.sqrt((r * r - sapma * sapma) / yatay), y = bas.y + d.y * m; if (m > 0 && m < enUzak && y > 0 && y < 6.5 * t.b) enUzak = m;
  }
  return enUzak;
}
// dikey silindire çarpma (variller ve oyuncular)
function silindir(bas, d, cx, cz, r, y0, y1, enUzak) {
  const yatay = d.x * d.x + d.z * d.z; if (yatay < 1e-6) return null;
  const ex = cx - bas.x, ez = cz - bas.z, u = (ex * d.x + ez * d.z) / yatay; if (u < 0) return null;
  const sapma = Math.hypot(ex - d.x * u, ez - d.z * u); if (sapma > r) return null;
  const yarim = Math.sqrt((r * r - sapma * sapma) / yatay), m = Math.max(0, u - yarim);
  if (m >= enUzak) return null;
  const y = bas.y + d.y * m; if (y < y0 || y > y1) return null;
  return { m, y };
}
// yapı yalnızca yolun üstüne kurulamaz
const yolUstu = (x, z) => YOLLAR.some(yol => yol.some(q => Math.abs(x - q[0]) < 9 && Math.abs(z - q[1]) < 9));
module.exports = { S, VR, VH, variller, agaclar, yolUstu, agacaCarpma, silindir, YOLLAR };
