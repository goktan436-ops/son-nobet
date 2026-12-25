// İnşaat kuralları: hem oyun hem sunucu bunu kullanır
(function (kok) {
  const H = 3, K = 3, ADIM = .5, KALINLIK = .2, MAXKAT = 4;
  const TIP = {
    zemin: { ad: 'Zemin', maliyet: 50 }, duvar: { ad: 'Duvar', maliyet: 40 }, pencere: { ad: 'Pencere', maliyet: 40 },
    bosluk: { ad: 'Kapı Boşluğu', maliyet: 35 }, kapi: { ad: 'Kapı', maliyet: 60 }, merdiven: { ad: 'Merdiven', maliyet: 60 }, direk: { ad: 'Direk', maliyet: 10 }
  };
  const SEVIYE = [{ ad: 'Ahşap', can: 250, carpan: 1, mermi: .3, roket: 2.5 }, { ad: 'Taş', can: 550, carpan: 2, mermi: .12, roket: 1.6 }, { ad: 'Metal', can: 1000, carpan: 4, mermi: .05, roket: 1 }];
  const KENAR = { duvar: 1, pencere: 1, bosluk: 1 };
  const yuva = p => KENAR[p.tip] ? `e,${p.i},${p.j},${p.k},${p.e}` : p.tip === 'kapi' ? `k,${p.i},${p.j},${p.k},${p.e}` : `${p.tip},${p.i},${p.j},${p.k}`;
  const maliyet = (tip, m) => TIP[tip].maliyet * SEVIYE[m || 0].carpan;
  // çarpışma kutuları [x0,y0,z0,x1,y1,z1,basamak]
  function kutular(p) {
    const x = p.i * H, z = p.j * H, y = p.k * K, t = KALINLIK / 2;
    if (p.tip === 'zemin') return [[x, y - (p.k ? .1 : 0), z, x + H, y + .15, z + H]];
    if (p.tip === 'direk') return [[x - .09, y, z - .09, x + .09, y + K, z + .09]];
    if (p.tip === 'merdiven') { // 10 basamak; r: çıkış yönü 0:+z 1:+x 2:-z 3:-x
      const l = [];
      for (let n = 0; n < 10; n++) {
        const a = n * .3, b = a + .3, h = y + (n + 1) * .3, alt = Math.max(y, h - .6);
        l.push(p.r === 0 ? [x + .5, alt, z + a, x + 2.5, h, z + b, 1] : p.r === 2 ? [x + .5, alt, z + H - b, x + 2.5, h, z + H - a, 1]
          : p.r === 1 ? [x + a, alt, z + .5, x + b, h, z + 2.5, 1] : [x + H - b, alt, z + .5, x + H - a, h, z + 2.5, 1]);
      }
      return l;
    }
    // kenar parçaları: u kenar boyunca (-1.5..1.5)
    const kes = (u0, u1, y0, y1, kal) => p.e === 0 ? [x + 1.5 + u0, y + y0, z - (kal || t), x + 1.5 + u1, y + y1, z + (kal || t)] : [x - (kal || t), y + y0, z + 1.5 - u1, x + (kal || t), y + y1, z + 1.5 - u0];
    if (p.tip === 'duvar') return [kes(-1.5, 1.5, 0, K)];
    if (p.tip === 'pencere') return [kes(-1.5, -.73, 0, K), kes(.71, 1.5, 0, K), kes(-.73, .71, 0, .92), kes(-.73, .71, 2.13, K)];
    if (p.tip === 'bosluk') return [kes(-1.5, -.8, 0, K), kes(.74, 1.5, 0, K), kes(-.8, .74, 2.16, K)];
    return p.acik ? [] : [kes(-.8, .74, 0, 2.16, .07)]; // kapı
  }
  const merkez = p => KENAR[p.tip] || p.tip === 'kapi' ? [p.i * H + (p.e ? 0 : 1.5), p.k * K + 1.5, p.j * H + (p.e ? 1.5 : 0)]
    : p.tip === 'direk' ? [p.i * H, p.k * K + 1.5, p.j * H] : [p.i * H + 1.5, p.k * K + (p.tip === 'merdiven' ? 1.5 : 0), p.j * H + 1.5];

  class Yapilar {
    constructor() { this.hepsi = new Map(); this.yuvalar = new Map(); this.kare = new Map(); }
    kareleri(p) { const s = new Set(); for (const b of kutular({ ...p, acik: false })) for (let a = Math.floor(b[0] / H); a <= Math.floor(b[3] / H); a++) for (let c = Math.floor(b[2] / H); c <= Math.floor(b[5] / H); c++) s.add(a + ',' + c); return [...s]; }
    ekle(p) { p.b = kutular(p); p.kareler = this.kareleri(p); this.hepsi.set(p.id, p); this.yuvalar.set(yuva(p), p); for (const k of p.kareler) { if (!this.kare.has(k)) this.kare.set(k, new Set()); this.kare.get(k).add(p); } }
    sil(id) { const p = this.hepsi.get(id); if (!p) return null; this.hepsi.delete(id); this.yuvalar.delete(yuva(p)); for (const k of p.kareler) { const s = this.kare.get(k); if (s) { s.delete(p); if (!s.size) this.kare.delete(k); } } return p; }
    temizle() { this.hepsi.clear(); this.yuvalar.clear(); this.kare.clear(); }
    yakin(x, z) { const s = new Set(), a = Math.floor(x / H), c = Math.floor(z / H); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const p of this.kare.get((a + i) + ',' + (c + j)) || []) s.add(p); return s; }
    // yürüme: ayağın basacağı yükseklik, duvar engeli, tavan
    zemin(x, z, ayak) { let h = 0; for (const p of this.yakin(x, z)) for (const b of p.b) { const r = b[6] ? .05 : .3; if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && b[4] <= ayak + ADIM && b[4] > h) h = b[4]; } return h; }
    engel(x, z, ayak) { for (const p of this.yakin(x, z)) for (const b of p.b) { const r = b[6] ? .05 : .32; if (b[4] <= ayak + ADIM || b[1] >= ayak + 1.8) continue; const dx = x - Math.max(b[0], Math.min(x, b[3])), dz = z - Math.max(b[2], Math.min(z, b[5])); if (dx * dx + dz * dz < r * r) return true; } return false; }
    tavan(x, z, ayak) { let t = 1e9; for (const p of this.yakin(x, z)) for (const b of p.b) if (x > b[0] - .2 && x < b[3] + .2 && z > b[2] - .2 && z < b[5] + .2 && b[1] >= ayak + 1.6 && b[1] < t) t = b[1]; return t; }
    // ışın: en yakın parça ve uzaklığı
    isin(bas, d, en) {
      let parca = null;
      const yy = d.x * d.x + d.z * d.z;
      for (const p of this.hepsi.values()) {
        const c = merkez(p), ex = c[0] - bas.x, ez = c[2] - bas.z, u = yy > 1e-6 ? Math.max(0, (ex * d.x + ez * d.z) / yy) : 0;
        if (Math.hypot(ex - d.x * u, ez - d.z * u) > 2.6) continue;
        for (const b of p.b) {
          let t0 = 0, t1 = en;
          for (let a = 0; a < 3 && t0 <= t1; a++) {
            const o = a === 0 ? bas.x : a === 1 ? bas.y : bas.z, v = a === 0 ? d.x : a === 1 ? d.y : d.z;
            if (Math.abs(v) < 1e-9) { if (o < b[a] || o > b[a + 3]) t0 = 1e9; continue; }
            let m = (b[a] - o) / v, n = (b[a + 3] - o) / v; if (m > n) { const g = m; m = n; n = g; }
            if (m > t0) t0 = m; if (n < t1) t1 = n;
          }
          if (t0 <= t1 && t0 < en) { en = t0; parca = p; }
        }
      }
      return { m: en, p: parca };
    }
    // destek: temele bağlı olmayan parçalar çöker
    destekli(ek) {
      const l = [...this.hepsi.values()]; if (ek) l.push(ek);
      const S = new Set(), Y = new Set(), var_ = y => Y.has(y), al = p => { S.add(p); Y.add(yuva(p)); };
      for (const p of l) if (p.tip === 'zemin' && p.k === 0) al(p);
      const kenarlar = (i, j, k) => [`e,${i},${j},${k},0`, `e,${i},${j + 1},${k},0`, `e,${i},${j},${k},1`, `e,${i + 1},${j},${k},1`];
      const duvarli = p => kenarlar(p.i, p.j, p.k - 1).some(var_);
      for (let degisti = true; degisti;) {
        degisti = false;
        for (const p of l) {
          if (S.has(p)) continue;
          const { i, j, k, e, tip } = p; let ok = false;
          if (KENAR[tip]) ok = var_(`zemin,${i},${j},${k}`) || var_(e === 0 ? `zemin,${i},${j - 1},${k}` : `zemin,${i - 1},${j},${k}`) || var_(`e,${i},${j},${k - 1},${e}`);
          else if (tip === 'zemin') ok = duvarli(p) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const q = this.yuvalar.get(`zemin,${i + a},${j + b},${k}`); return q && S.has(q) && duvarli(q); });
          else if (tip === 'kapi') { const q = this.yuvalar.get(`e,${i},${j},${k},${e}`); ok = !!q && q.tip === 'bosluk' && S.has(q); }
          else if (tip === 'merdiven') ok = var_(`zemin,${i},${j},${k}`);
          else ok = [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([a, b]) => var_(`zemin,${i + a},${j + b},${k}`)) || var_(`direk,${i},${j},${k - 1}`);
          if (ok) { al(p); degisti = true; }
        }
      }
      return S;
    }
    // yerleştirilebilir mi? sorun varsa yazısını döndürür
    kontrol(p, engelli) {
      if (!TIP[p.tip] || ![p.i, p.j, p.k].every(Number.isInteger) || Math.abs(p.i) > 660 || Math.abs(p.j) > 660) return 'Geçersiz';
      if (p.k < 0 || p.k >= MAXKAT) return 'Daha yükseğe yapılamaz';
      if ((KENAR[p.tip] || p.tip === 'kapi') && p.e !== 0 && p.e !== 1) return 'Geçersiz';
      if (p.tip === 'merdiven' && ![0, 1, 2, 3].includes(p.r)) return 'Geçersiz';
      if (this.yuvalar.has(yuva(p))) return 'Burası dolu';
      if (p.tip === 'kapi') { const q = this.yuvalar.get(`e,${p.i},${p.j},${p.k},${p.e}`); if (!q || q.tip !== 'bosluk') return 'Önce kapı boşluğu koy'; }
      if (p.tip === 'merdiven' && this.yuvalar.has(`zemin,${p.i},${p.j},${p.k + 1}`)) return 'Üstü kapalı';
      if (p.tip === 'zemin' && p.k > 0 && this.yuvalar.has(`merdiven,${p.i},${p.j},${p.k - 1}`)) return 'Altında merdiven var';
      if (p.tip === 'zemin' && p.k === 0 && engelli && engelli(p.i * H, p.j * H, H)) return 'Yol, ağaç ya da varil var';
      if (!this.destekli(p).has(p)) return p.tip === 'zemin' ? 'Altında duvar gerekli' : 'Önce zemin gerekli';
      return '';
    }
    // bu kutular bir oyuncunun içine giriyor mu
    ustunde(p, x, z, ayak) { return kutular(p).some(b => b[4] > ayak + ADIM && b[1] < ayak + 1.8 && x + .3 > b[0] && x - .3 < b[3] && z + .3 > b[2] && z - .3 < b[5]); }
  }
  const uzaklik = (p, x, y, z) => Math.min(...(p.b.length ? p.b : kutular({ ...p, acik: false })).map(b => Math.hypot(x - Math.max(b[0], Math.min(x, b[3])), y - Math.max(b[1], Math.min(y, b[4])), z - Math.max(b[2], Math.min(z, b[5])))));
  const API = { H, K, MAXKAT, TIP, SEVIYE, KENAR, yuva, maliyet, kutular, merkez, uzaklik, Yapilar };
  if (typeof module !== 'undefined') module.exports = API; else kok.YAPI = API;
})(typeof window !== 'undefined' ? window : null);
