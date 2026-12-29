// Son Nöbet — çok oyunculu sunucu
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const W = require('./world');

const PORT = +process.env.PORT || 3000;
const AD = process.env.SERVER_NAME || 'Son Nöbet #1';
const MAX = Math.max(1, +process.env.MAX_PLAYERS || 100);
const GOZ = 1.65, TICK = 1000 / 15;
// istemcideki SILAH tablosuyla aynı sıra: MK23, MAC-10, Pompalı, Dragunov, Desert Eagle, Fitilli
const SILAH = [
  { ad: 'MK23', hasar: 34, ara: .22, boy: 12, dol: 1.7, sacma: 1 },
  { ad: 'MAC-10', hasar: 18, ara: .075, boy: 30, dol: 2.0, sacma: 1 },
  { ad: 'Pompalı', hasar: 18, ara: .8, boy: 6, dol: 1.9, sacma: 9 },
  { ad: 'Dragunov', hasar: 120, ara: .85, boy: 10, dol: 2.6, sacma: 1 },
  { ad: 'Desert Eagle', hasar: 75, ara: .42, boy: 7, dol: 2.0, sacma: 1 },
  { ad: 'Fitilli Tüfek', hasar: 150, ara: 8, boy: 1, dol: 8.5, sacma: 1 },
  ...require('./silah-veri').PAKET_VERI];

const oyuncular = new Map(); // id -> oyuncu
const hurdalar = new Map();  // id -> {x,z}
let sonId = 0, sonHurda = 0;

const sayi = v => typeof v === 'number' && Number.isFinite(v);
const gonder = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const herkese = m => { const s = JSON.stringify(m); for (const p of oyuncular.values()) if (p.ws.readyState === 1) p.ws.send(s); };


// ---- inşaat ----
const crypto = require('crypto');
const Y = require('./yapi');
const yapilar = new Y.Yapilar();
const YAPI_DOSYA = process.env.YAPI_DOSYA || path.join(__dirname, 'yapi.json');
const C = require('./craft'), KODLAR = require('./kodlar');
const CRAFT_ACIK = process.env.CRAFT !== '0';
const bagli = new Map(); // kod özeti -> cihaz
const KISI_SINIRI = 250, TOPLAM_SINIR = 2500;
const kasalar = new Map(); // sahip -> envanter
const yeniKasa = () => ({ ...C.BASLANGIC, s: [], r: C.ROKET_TARIF.map(() => 0) });
function kasa(s) { let k = kasalar.get(s); if (!k) kasalar.set(s, k = yeniKasa()); return k; }
let sonYapi = 0, degisti = false;
const acikHal = p => ({ id: p.id, tip: p.tip, i: p.i, j: p.j, k: p.k, e: p.e, r: p.r, m: p.m, can: p.can, acik: p.acik, s: p.s });

// ---- kalıcı kayıt: Upstash ayarlıysa orada, değilse dosyada ----
const DB_URL = process.env.UPSTASH_REDIS_REST_URL, DB_SIFRE = process.env.UPSTASH_REDIS_REST_TOKEN, DB = !!(DB_URL && DB_SIFRE);
const DB_ANAHTAR = 'sonnobet:yapi';
let yuklendi = false;
async function dbKomut(komut) {
  const r = await fetch(DB_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + DB_SIFRE }, body: JSON.stringify(komut), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('veritabanı ' + r.status);
  return (await r.json()).result;
}
// ---- wipe: varsayılan 30 günde bir, 20:00 (Türkiye) ----
const WIPE_MS = Math.max(0, Number(process.env.WIPE_GUN ?? 30) || 0) * 86400000;
const siradakiWipe = () => WIPE_MS ? new Date(Date.now() + WIPE_MS).setUTCHours(17, 0, 0, 0) : 0;
let wipeZamani = siradakiWipe();
// ---- sunucu yeniden kurulunca kaybolmasın: oyuncu cihazlarında şifreli yedek ----
const zlib = require('zlib');
const GIZLI = process.env.GIZLI || process.env.RENDER_SERVICE_ID || '';
const YEDEK_ANAHTAR = GIZLI && crypto.createHash('sha256').update('sonnobet-yedek:' + GIZLI).digest();
let bosAcildi = false, geriZ = 0, yedek = null;
const veriHali = () => {
  for (const p of oyuncular.values()) yerKaydet(p);
  return { z: Date.now(), yapilar: [...yapilar.hepsi.values()].map(acikHal), kasalar: [...kasalar].filter(x => x[0][0] !== 'T'), kodlar: [...bagli], wipe: wipeZamani, toplar: topS.kayit(), sandiklar: [...sandiklar] };
};
function yerKaydet(p) { // çıktığın yerde uyuyarak kalır, girince oradan devam edersin
  if (p.test) return; const k = kasa(p.s); k.ad = p.ad;
  if (p.olu) { delete k.poz; delete k.can; return; }
  k.zaman = Date.now();
  k.poz = [p.x, p.heli ? GOZ : p.y, p.z, p.yaw].map(v => +v.toFixed(2)); k.can = p.can;
}
function sifrele(o) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', YEDEK_ANAHTAR, iv);
  const g = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(o))), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), g]).toString('base64');
}
function yedekAl(metin) {
  if (!YEDEK_ANAHTAR || !bosAcildi) return false;
  let v; try {
    const b = Buffer.from(metin, 'base64'), c = crypto.createDecipheriv('aes-256-gcm', YEDEK_ANAHTAR, b.subarray(0, 12)); c.setAuthTag(b.subarray(12, 28));
    v = JSON.parse(zlib.gunzipSync(Buffer.concat([c.update(b.subarray(28)), c.final()]), { maxOutputLength: 2e7 }));
  } catch (e) { return false; }
  if (v.wipe && v.wipe < Date.now()) return false;
  const tam = v.z > geriZ && ![...oyuncular.values()].some(p => !p.test);
  if (tam) { geriZ = v.z; yapilar.temizle(); topS.temizle(); sandiklar.clear(); uygula(v); }
  else for (const [k, n] of v.kasalar) if (!kasalar.has(k)) kasalar.set(k, { ...yeniKasa(), ...n });
  degisti = true; return true;
}
function uygula(v) {
  if (!v) { degisti = true; bosAcildi = true; return; }
  for (const p of v.yapilar) { p.can = Math.min(p.can, Y.SEVIYE[p.m].can); yapilar.ekle(p); sonYapi = Math.max(sonYapi, p.id); }
  for (const [k, n] of v.kasalar) kasalar.set(k, typeof n === 'number' ? { ...yeniKasa(), odun: n } : { ...yeniKasa(), ...n }); // eski kayıt: sayı = odun
  for (const [h, c] of v.kodlar || []) bagli.set(h, c);
  topS.yukle(v.toplar);
  if (v.sandiklar && v.sandiklar.length) { sandiklar.clear(); for (const [id, q] of v.sandiklar) { sandiklar.set(id, q); sonSandik = Math.max(sonSandik, id); } eksikSandik(); }
  if (WIPE_MS && v.wipe) wipeZamani = Math.min(v.wipe, siradakiWipe()); else degisti = true;
}
async function yukle() {
  try {
    let ham = null;
    if (DB) ham = await dbKomut(['GET', DB_ANAHTAR]);
    else try { ham = fs.readFileSync(YAPI_DOSYA, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    uygula(ham ? JSON.parse(ham) : null);
    yuklendi = true;
    console.log(`Kayıt: ${DB ? 'veritabanı' : 'dosya'}, ${yapilar.hepsi.size} parça` + (wipeZamani ? `, sıradaki wipe ${new Date(wipeZamani).toISOString()}` : ''));
  } catch (e) { console.log('Kayıt yüklenemedi:', e.message); }
}
// yüklenmeden asla kaydetme: boş dünya eski kaydın üstüne yazılmasın
async function kaydet() {
  if (!degisti || !yuklendi) return;
  degisti = false;
  const veri = JSON.stringify(veriHali());
  try { if (DB) await dbKomut(['SET', DB_ANAHTAR, veri]); else await fs.promises.writeFile(YAPI_DOSYA, veri); }
  catch (e) { degisti = true; console.log('Kayıt yazılamadı:', e.message); }
}
setInterval(kaydet, DB ? 60000 : 20000);
for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => kaydet().finally(() => process.exit(0)));
function wipeYap() {
  topS.temizle(); yapilar.temizle(); kasalar.clear(); wipeZamani = siradakiWipe(); degisti = true;
  herkese({ t: 'yapitemiz' });
  for (const p of oyuncular.values()) envYolla(p);
  herkese({ t: 'wipe', kalan: wipeZamani ? wipeZamani - Date.now() : 0 });
  herkese({ t: 'bilgi', yazi: 'WIPE yapıldı: evler ve malzemeler sıfırlandı' });
  kaydet();
}
let oncekiKalan = Infinity;
setInterval(() => {
  if (!yuklendi || !wipeZamani) return;
  const kalan = wipeZamani - Date.now();
  if (kalan <= 0) { wipeYap(); oncekiKalan = Infinity; return; }
  for (const [ms, yazi] of [[86400000, '1 gün'], [3600000, '1 saat'], [600000, '10 dakika'], [60000, '1 dakika']])
    if (oncekiKalan > ms && kalan <= ms) herkese({ t: 'bilgi', yazi: 'Wipe\'a ' + yazi + ' kaldı' });
  oncekiKalan = kalan;
}, 1000);
// duvarlar mermiyi, roketi ve görüşü keser
const agacIsini = W.agacaCarpma;
W.agacaCarpma = (bas, d, en) => yapilar.isin(bas, d, require('./santral').isin(bas, d, require('./benzin').isin(istasyonlar, bas, d, agacIsini(bas, d, en)))).m;
function envYolla(p, fark) { gonder(p.ws, { t: 'envanter', e: kasa(p.s), fark }); }
function kaynakVer(p, fark) { const k = kasa(p.s); for (const a in fark) k[a] = Math.max(0, Math.min(99999, k[a] + fark[a])); degisti = true; envYolla(p, fark); }
const yeter = (p, ucret) => !!p.hile.kaynak || Object.keys(ucret).every(a => kasa(p.s)[a] >= ucret[a]);
function harca(p, ucret) { if (!p.hile.kaynak) kaynakVer(p, Object.fromEntries(Object.entries(ucret).map(([a, n]) => [a, -n]))); }
const yapiUcreti = (tip, m) => ({ [C.SEVIYE_KAYNAK[m]]: Y.maliyet(tip, m) });
const silahVar = (p, w) => !CRAFT_ACIK || w === 0 || kasa(p.s).s.includes(w);
const yapiUyar = (p, yazi) => gonder(p.ws, { t: 'yapihata', yazi });
function yikParca(id, kirildi) {
  if (!yapilar.sil(id)) return;
  herkese({ t: 'yapisil', id, kirildi });
  const S = yapilar.destekli(); // desteksiz kalanlar çöker
  for (const q of [...yapilar.hepsi.values()]) if (!S.has(q)) { yapilar.sil(q.id); herkese({ t: 'yapisil', id: q.id, kirildi: 1 }); }
  degisti = true;
}
function yapiHasar(q, h) {
  if (h <= 0 || !yapilar.hepsi.has(q.id)) return;
  q.can -= Math.max(1, Math.round(h)); degisti = true;
  if (q.can <= 0) return yikParca(q.id, 1);
  herkese({ t: 'yapidurum', id: q.id, can: q.can, vuruldu: 1 });
}
const engelli = (x, z, b) => {
  if (EV.yakin(istasyonlar, x + b / 2, z + b / 2, 26) || SN.icinde(x + b / 2, z + b / 2, 8)) return true;
  for (const [ax, az] of [[0, 0], [b, 0], [0, b], [b, b], [b / 2, b / 2]]) if (W.yolUstu(x + ax, z + az)) return true;
  if (Math.abs(x) > W.S - 4 || Math.abs(z) > W.S - 4) return true;
  return W.agaclar.some(t => t.x > x - .4 && t.x < x + b + .4 && t.z > z - .4 && t.z < z + b + .4) || W.variller.some(v => v.x > x - .5 && v.x < x + b + .5 && v.z > z - .5 && v.z < z + b + .5);
};
function yap(p, m) {
  if (p.olu || p.el || Date.now() - (p.yapT || 0) < 250) return;
  if (!yuklendi) return yapiUyar(p, 'Kayıtlar yükleniyor, biraz bekle');
  const q = { tip: String(m.tip), i: m.i, j: m.j, k: m.k };
  if (Y.KENAR[q.tip] || q.tip === 'kapi') q.e = m.e;
  if (q.tip === 'merdiven') q.r = m.r;
  const sorun = yapilar.kontrol(q, engelli); if (sorun) return yapiUyar(p, sorun);
  const c = Y.merkez(q); if (Math.hypot(c[0] - p.x, c[1] - p.y, c[2] - p.z) > 10) return yapiUyar(p, 'Çok uzak');
  for (const o of oyuncular.values()) if (!o.olu && yapilar.ustunde(q, o.x, o.z, o.y - GOZ)) return yapiUyar(p, 'Orada biri duruyor');
  if ([...yapilar.hepsi.values()].filter(x => x.s === p.s).length >= KISI_SINIRI || yapilar.hepsi.size >= TOPLAM_SINIR) return yapiUyar(p, 'Parça sınırına ulaşıldı');
  const ucret = yapiUcreti(q.tip, 0); if (!yeter(p, ucret)) return yapiUyar(p, 'Odun yetmiyor');
  p.yapT = Date.now(); p.koruma = 0;
  Object.assign(q, { id: ++sonYapi, m: 0, can: Y.SEVIYE[0].can, s: p.s });
  if (q.tip === 'kapi') q.acik = false;
  yapilar.ekle(q); harca(p, ucret);
  herkese({ t: 'yapiekle', y: acikHal(q), id: p.id });
}
function yakinParca(p, id, uzak) {
  const q = yapilar.hepsi.get(id); if (!q || p.olu) return null;
  return Y.uzaklik(q, p.x, p.y - .5, p.z) > uzak ? null : q;
}
function yukselt(p, m) {
  const q = yakinParca(p, m.id, 6); if (!q || Date.now() - (p.yapT || 0) < 250) return;
  if (q.s !== p.s) return yapiUyar(p, 'Bu parça senin değil');
  if (q.m >= 2) return yapiUyar(p, 'Zaten en sağlam seviyede');
  const ucret = yapiUcreti(q.tip, q.m + 1), a = C.SEVIYE_KAYNAK[q.m + 1]; if (!yeter(p, ucret)) return yapiUyar(p, C.KAYNAK[a] + ' yetmiyor (' + ucret[a] + ')');
  p.yapT = Date.now(); q.m++; q.can = Y.SEVIYE[q.m].can; harca(p, ucret);
  herkese({ t: 'yapidurum', id: q.id, can: q.can, m: q.m });
}
function yik(p, m) {
  const q = yakinParca(p, m.id, 6); if (!q || Date.now() - (p.yapT || 0) < 250) return;
  if (q.s !== p.s && !p.admin) return yapiUyar(p, 'Bu parça senin değil');
  p.yapT = Date.now();
  if (q.s === p.s && !p.hile.kaynak) kaynakVer(p, { [C.SEVIYE_KAYNAK[q.m]]: Math.floor(Y.maliyet(q.tip, q.m) / 2) });
  yikParca(q.id, 0);
}
function kapiAc(p, m) {
  const q = yakinParca(p, m.id, 3); if (!q || q.tip !== 'kapi' || Date.now() - (p.kapiT || 0) < 300) return;
  if (q.s !== p.s) return yapiUyar(p, 'Kapı kilitli');
  if (q.acik) { q.acik = false; for (const o of oyuncular.values()) if (!o.olu && yapilar.ustunde(q, o.x, o.z, o.y - GOZ)) { q.acik = true; return yapiUyar(p, 'Kapının önü dolu'); } }
  else q.acik = true;
  p.kapiT = Date.now(); q.b = Y.kutular(q); degisti = true;
  herkese({ t: 'yapidurum', id: q.id, can: q.can, acik: q.acik });
}
function agacKes(p, m) { // çekiçle ağaçtan malzeme
  if (p.olu || !sayi(m.x) || !sayi(m.z) || Date.now() - (p.agacT || 0) < 550) return;
  const t = W.agaclar.find(t => Math.abs(t.x - m.x) < .5 && Math.abs(t.z - m.z) < .5); if (!t || Math.hypot(t.x - p.x, t.z - p.z) > 3.5) return;
  p.agacT = Date.now(); kaynakVer(p, { odun: 30 });
}
function insaMod(p, m) { p.insa = !!m.a; }
// patlama duvarları yıkar; duvar arkasındakini korur
function yapiPatlama(r, T, dogrudan) {
  for (const q of [...yapilar.hepsi.values()]) {
    const u = q === dogrudan ? 0 : Y.uzaklik(q, r.x, r.y, r.z); if (u > T.cap * .6) continue;
    yapiHasar(q, T.duvar * (1 - .7 * u / (T.cap * .6)));
  }
}
function siperde(x, y, z, q) {
  const bas = { x, y: y + .12, z }, dx = q.x - x, dy = q.y - .75 - bas.y, dz = q.z - z, l = Math.hypot(dx, dy, dz);
  return l > .5 && !!yapilar.isin(bas, { x: dx / l, y: dy / l, z: dz / l }, l - .3).p;
}
function evYeri(s) { // kendi evin varsa orada doğarsın
  const l = [...yapilar.hepsi.values()].filter(q => q.s === s && q.tip === 'zemin' && q.k === 0 && !yapilar.yuvalar.has(`merdiven,${q.i},${q.j},0`));
  return l.length ? { x: l[0].i * 3 + 1.5, z: l[0].j * 3 + 1.5, y: GOZ + .15 } : null;
}
function dogumYeri() {
  for (let i = 0; i < 40; i++) {
    const x = (Math.random() - .5) * 240, z = (Math.random() - .5) * 240;
    if (W.agacaCarpma({ x, y: 1, z: z - 2 }, { x: 0, y: 0, z: 1 }, 4) < 4 || yapilar.yakin(x, z).size || EV.yakin(istasyonlar, x, z, 24)) continue;
    if ([...oyuncular.values()].every(p => p.olu || Math.hypot(p.x - x, p.z - z) > 15)) return { x, z };
  }
  return { x: (Math.random() - .5) * 240, z: (Math.random() - .5) * 240 };
}
function hurdaEkle(x, z) {
  const id = ++sonHurda; hurdalar.set(id, { x, z }); herkese({ t: 'hurda+', id, x, z });
  if (hurdalar.size > 60) { const eski = hurdalar.keys().next().value; hurdalar.delete(eski); herkese({ t: 'hurda-', id: eski }); }
}
function elindekiniBirak(p) {
  if (!p.el) return; p.el = false;
  hurdaEkle(p.x - Math.sin(p.yaw) * 1.4, p.z - Math.cos(p.yaw) * 1.4);
}
function dogur(p) {
  const poz = p.devam; p.devam = null;
  const y = poz ? { x: poz[0], y: poz[1], z: poz[2], yaw: poz[3] } : p.test ? { x: TEST.x + (Math.random() - .5) * 7, z: TEST.z + (Math.random() - .5) * 4 } : evYeri(p.s) || dogumYeri();
  Object.assign(p, { x: y.x, z: y.z, y: y.y || GOZ, can: (poz && kasa(p.s).can) || 100, olu: false, koruma: Date.now() + 3000, gecmis: [], pay: 20, son: Date.now(), mermi: SILAH.map(() => ({ n: 0, t: 0 })) });
  if (!poz) kasa(p.s).hayat = YENI_HAYAT();
  p.sira++; // eski konum paketlerini yok say
  gonder(p.ws, { t: 'dogdun', x: p.x, y: p.y, z: p.z, sira: p.sira, yaw: y.yaw, can: p.can });
}
// gecikme telafisi: hedefin, ateş edenin ekranda gördüğü andaki konumu
function gecmisKonum(p, an) {
  for (let i = p.gecmis.length - 1; i >= 0; i--) if (p.gecmis[i].t <= an) return p.gecmis[i];
  return p.gecmis[0] || p;
}
// ---- uyuyanlar (çıkmış oyuncuların yerdeki bedeni): vurulabilir ----
function uyuyanKayitlar() {
  const acik = new Set(), adlar = new Set();
  for (const p of oyuncular.values()) { acik.add(p.s); adlar.add(p.ad); }
  // aynı isimden yalnız en son çıkan görünür (farklı tarayıcıdan girenler çoğalmasın)
  return [...kasalar].filter(([s, k]) => k.poz && k.ad && s[0] !== 'T' && !acik.has(s))
    .sort((a, b) => (b[1].zaman || 0) - (a[1].zaman || 0))
    .filter(([, k]) => !adlar.has(k.ad) && adlar.add(k.ad)).slice(0, 60);
}
const uyuMap = new Map();
function hedefler() {
  const l = [...oyuncular.values()];
  for (const [s, k] of uyuyanKayitlar()) {
    let q = uyuMap.get(s);
    if (!q) uyuMap.set(s, q = { uyuyan: true, id: 0, s, hile: {}, koruma: 0, ws: { readyState: 0 }, gecmis: [], olu: false });
    Object.assign(q, { k, ad: k.ad, x: k.poz[0], y: k.poz[1], z: k.poz[2] }); l.push(q);
  }
  return l;
}
const boy = q => q.uyuyan ? .6 : 1.85, en_ = (q, r) => q.uyuyan ? .8 : r;
// ---- çantalar: yere atılan ve ölünce düşen eşyalar ----
const cantalar = new Map(); let sonCanta = 0;
const cantaListe = () => [...cantalar].map(([id, c]) => [id, c.x, c.y, c.z, c.ad]);
const cantaYay = () => herkese({ t: 'cantalar', l: cantaListe() });
const bosIc = () => ({ s: [], r: C.ROKET_TARIF.map(() => 0), m: {} });
const bosMu = ic => !ic.s.length && !ic.r.some(n => n > 0) && !Object.values(ic.m).some(n => n > 0);
function cantaKoy(ic, x, y, z, ad) {
  if (bosMu(ic)) return;
  cantalar.set(++sonCanta, { x: +x.toFixed(2), y: +Math.max(0, y).toFixed(2), z: +z.toFixed(2), ad, ic, t: Date.now() });
  if (cantalar.size > 150) cantalar.delete(cantalar.keys().next().value);
  cantaYay();
}
function hepsiniDusur(k, x, y, z, ad) {
  const ic = bosIc();
  ic.s = k.s.splice(0); ic.r = k.r.slice(); k.r = k.r.map(() => 0);
  for (const a in k) if (typeof k[a] === 'number' && !['can', 'zaman'].includes(a)) { if (k[a] > 0) ic.m[a] = k[a]; k[a] = 0; }
  cantaKoy(ic, x, y, z, ad); degisti = true;
}
function esyaAt(p, m) {
  if (p.olu || p.test || p.heli || typeof m.k !== 'string' || Date.now() - (p.atT || 0) < 250) return;
  const k = kasa(p.s), ic = bosIc(), silah = /^s(\d+)$/.exec(m.k), roket = /^r(\d+)$/.exec(m.k);
  let n = Math.max(1, Math.min(99999, m.n | 0));
  if (silah) { const i = k.s.indexOf(+silah[1]); if (i < 0) return; ic.s = k.s.splice(i, 1); }
  else if (roket) { const i = +roket[1]; n = Math.min(n, k.r[i] || 0); if (!(n > 0)) return; k.r[i] -= n; ic.r[i] = n; }
  else if (Object.prototype.hasOwnProperty.call(C.KAYNAK, m.k)) { n = Math.min(n, k[m.k] || 0); if (!(n > 0)) return; k[m.k] -= n; ic.m[m.k] = n; }
  else return;
  p.atT = Date.now(); degisti = true;
  cantaKoy(ic, p.x - Math.sin(p.yaw) * 1.5, p.y - GOZ, p.z - Math.cos(p.yaw) * 1.5, p.ad);
  envYolla(p);
}
function cantaAl(p, m) {
  const c = cantalar.get(m.id); if (!c || p.olu || p.test || p.heli) return;
  if (Math.hypot(p.x - c.x, p.z - c.z) > 3.5 || Math.abs(p.y - GOZ - c.y) > 3) return;
  const k = kasa(p.s), ic = c.ic, fark = {};
  ic.s = ic.s.filter(w => k.s.includes(w) || !k.s.push(w)); // sende olan silah çantada kalır
  ic.r = ic.r.map((n, i) => { const a = Math.max(0, Math.min(n, 20 - (k.r[i] || 0))); k.r[i] = (k.r[i] || 0) + a; return n - a; });
  for (const a in ic.m) {
    const sinir = a === 'fuze' ? C.FUZE_EN : 99999, al = Math.max(0, Math.min(ic.m[a], sinir - (k[a] || 0)));
    k[a] = (k[a] || 0) + al; ic.m[a] -= al; if (al && C.KAYNAK[a]) fark[a] = al;
  }
  degisti = true; if (bosMu(ic)) cantalar.delete(m.id);
  envYolla(p, fark); cantaYay();
}
setInterval(() => { let d = false; for (const [id, c] of cantalar) if (Date.now() - c.t > 900000) { cantalar.delete(id); d = true; } if (d) cantaYay(); }, 30000);
function vur(atan, hedef, hasar, silah, kafa) {
  if (atan.test && !hedef.test) return;
  if (hedef.uyuyan) {
    const k = hedef.k, ad = SILAH[silah] ? SILAH[silah].ad : silah;
    if (!k.poz) return;
    k.can = (k.can ?? 100) - hasar; degisti = true;
    gonder(atan.ws, { t: 'isabet', kafa, hasar });
    if (k.can > 0) return;
    hepsiniDusur(k, hedef.x, hedef.y - GOZ, hedef.z, hedef.ad);
    delete k.poz; delete k.can; atan.kill++;
    for (const x of kasalar.values()) if (x !== k && x.ad === k.ad) delete x.poz; // gizli kopya bedenler geri gelmesin
    herkese({ t: 'oldurme', atan: atan.ad, olen: hedef.ad + ' (uyuyordu)', silah: ad, kafa });
    skorGonder(); uyuyanYay(); return;
  }
  if (hedef.heli && silah !== 'Helikopter düştü') return; // zırhlı kokpit: hasarı helikopter alır
  if (hedef.olu || hedef.hile.olumsuz || Date.now() < hedef.koruma) return;
  hedef.can -= hasar;
  if (atan !== hedef) gonder(atan.ws, { t: 'isabet', kafa, hasar });
  herkese({ t: 'sars', id: hedef.id });
  if (hedef.can > 0) { if (!hedef.test && (hasar >= 30 || Math.random() < .25)) hayatAl(kasa(hedef.s)).kan = true; gonder(hedef.ws, { t: 'can', can: hedef.can }); return; }
  hedef.can = 0; hedef.olu = true; hedef.olum++; if (atan !== hedef) atan.kill++;
  elindekiniBirak(hedef);
  if (!hedef.test && CRAFT_ACIK) { hepsiniDusur(kasa(hedef.s), hedef.x, hedef.y - GOZ, hedef.z, hedef.ad); envYolla(hedef); }
  gonder(hedef.ws, { t: 'oldun', kim: atan.ad, silah: SILAH[silah] ? SILAH[silah].ad : silah });
  herkese({ t: 'oldurme', atan: atan.ad, olen: hedef.ad, silah: SILAH[silah] ? SILAH[silah].ad : silah, kafa });
  skorGonder();
  setTimeout(() => { if (oyuncular.get(hedef.id) === hedef) dogur(hedef); }, 4000);
}
// ---- hayatta kalma: tokluk, su, radyasyon, sıcaklık, kanama ----
const SV = require('./santral-veri'), RAD_YARICAP = Math.max(SV.hx, SV.hz) + 40, GUN_MS = 1200000;
const YENI_HAYAT = () => ({ a: 100, su: 100, rad: 0, isi: 37, kan: false });
function hayatAl(k) { return k.hayat || (k.hayat = YENI_HAYAT()); }
const gunIsigi = () => Math.max(0, Math.min(1, Math.sin((Date.now() % GUN_MS) / GUN_MS * Math.PI * 2) * 1.6 + .35));
function hayatYolla(p) { const h = hayatAl(kasa(p.s)); gonder(p.ws, { t: 'hayat', a: Math.round(h.a), su: Math.round(h.su), rad: Math.round(h.rad), isi: +h.isi.toFixed(1), kan: h.kan, can: Math.ceil(p.can) }); }
function hayattanOl(p, sebep) {
  p.can = 0; p.olu = true; p.olum++; elindekiniBirak(p);
  if (CRAFT_ACIK) { hepsiniDusur(kasa(p.s), p.x, p.y - GOZ, p.z, p.ad); envYolla(p); }
  gonder(p.ws, { t: 'oldun', kim: 'Hayatta kalma', silah: sebep });
  herkese({ t: 'oldurme', atan: sebep, olen: p.ad, silah: 'hayatta kalma' });
  skorGonder();
  setTimeout(() => { if (oyuncular.get(p.id) === p) dogur(p); }, 4000);
}
function hayatAdim() { // 2 saniyede bir
  const gece = gunIsigi() < .25;
  for (const p of oyuncular.values()) {
    if (p.olu || p.test || p.hile.olumsuz) continue;
    const h = hayatAl(kasa(p.s));
    h.isi += ((gece ? 35 : 37) - h.isi) * .04;
    const soguk = h.isi < 36 ? 1.6 : 1;
    h.a = Math.max(0, h.a - .1 * soguk); h.su = Math.max(0, h.su - .15);
    const yakin = Math.hypot(p.x - SV.x, p.z - SV.z) < RAD_YARICAP;
    h.rad = Math.max(0, Math.min(100, h.rad + (yakin ? 1.2 : -.4)));
    let zarar = 0, sebep = '';
    const ekle = (n, ad) => { zarar += n; sebep = ad; };
    if (h.a <= 0) ekle(1, 'Açlık');
    if (h.su <= 0) ekle(2, 'Susuzluk');
    if (h.rad > 50) ekle(h.rad > 80 ? 2 : 1, 'Radyasyon');
    if (h.kan) ekle(2, 'Kan kaybı');
    if (zarar && Date.now() > p.koruma) p.can -= zarar;
    else if (!zarar && p.can < 100 && h.a > 50 && h.su > 50 && h.rad < 25) p.can = Math.min(100, p.can + .5);
    degisti = true;
    if (p.can <= 0) hayattanOl(p, sebep); else hayatYolla(p);
  }
}
setInterval(hayatAdim, +process.env.HAYAT_MS || 2000);
function kullan(p, m) {
  if (p.olu || p.test || typeof m.k !== 'string' || Date.now() - (p.kullanT || 0) < 1200) return;
  const k = kasa(p.s), h = hayatAl(k);
  const etki = { konserve: () => { h.a = Math.min(100, h.a + 40); p.can = Math.min(100, p.can + 5); }, matara: () => { h.su = Math.min(100, h.su + 45); },
    bandaj: () => { h.kan = false; p.can = Math.min(100, p.can + 15); }, hap: () => { h.rad = Math.max(0, h.rad - 50); }, kit: () => { h.kan = false; p.can = Math.min(100, p.can + 60); } };
  if (!Object.prototype.hasOwnProperty.call(etki, m.k) || !(k[m.k] > 0)) return;
  p.kullanT = Date.now(); k[m.k]--; etki[m.k](); degisti = true; envYolla(p); hayatYolla(p);
}
function varilVur(i, hasar, vuran) {
  const v = W.variller[i]; if (v.kirik) return;
  v.can -= hasar; if (v.can > 0) return;
  v.kirik = true; herkese({ t: 'varil', i, kirik: true }); hurdaEkle(v.x, v.z);
  if (vuran) kaynakVer(vuran, { metal: 40, kukurt: 20, ...parcaUret(2) });
  setTimeout(() => { v.kirik = false; v.can = 3; herkese({ t: 'varil', i, kirik: false }); }, 90000);
}
// ---- roketler: uçuş ve patlama sunucuda hesaplanır ----
const RT = require('./silah-veri').ROKET_TIPI, RPG_NO = SILAH.findIndex(s => s.sinif === 'roket');
const roketler = [];
function roket(p, m) {
  const s = SILAH[RPG_NO], T = RT[m.tip], now = Date.now();
  if (!T || !Number.isInteger(m.tip) || !sayi(m.n) || p.olu || p.el) return;
  if (![m.o, m.d].every(v => Array.isArray(v) && v.length === 3 && v.every(sayi))) return;
  if (Math.hypot(m.o[0] - p.x, m.o[1] - p.y, m.o[2] - p.z) > 5) return;
  if (now - (p.roketT || 0) < s.dol * 850) return; // doldurma süresi
  if (!silahVar(p, RPG_NO)) return;
  if (CRAFT_ACIK && !p.hile.mermi) { const k = kasa(p.s); if (!(k.r[m.tip] > 0)) return; k.r[m.tip]--; degisti = true; envYolla(p); }
  const l = Math.hypot(...m.d); if (l < .5 || l > 1.5) return;
  p.roketT = now; p.koruma = 0;
  const d = m.d.map(v => v / l);
  roketler.push({ sahip: p, n: m.n, tip: m.tip, x: m.o[0], y: m.o[1], z: m.o[2], v: d.map(v => v * T.hiz), t: 0, an: now });
  const paket = JSON.stringify({ t: 'roket', id: p.id, n: m.n, tip: m.tip, o: m.o, d });
  for (const q of oyuncular.values()) if (q !== p && q.ws.readyState === 1) q.ws.send(paket);
}
function roketPatla(r, hedef) {
  const T = RT[r.tip];
  herkese({ t: 'patla', id: r.sahip.id, n: r.n, tip: r.tip, p: [+r.x.toFixed(2), +r.y.toFixed(2), +r.z.toFixed(2)] });
  for (const q of hedefler()) {
    if (q.olu) continue;
    const u = q === hedef || q.s === hedef?.s ? 0 : Math.hypot(q.x - r.x, q.y - .75 - r.y, q.z - r.z);
    if (u > T.cap || q !== hedef && siperde(r.x, r.y, r.z, q)) continue;
    let h = T.hasar * (1 - .75 * u / T.cap); if (q === r.sahip) h *= .5; // kendine yarım hasar
    vur(r.sahip, q, Math.round(h), RPG_NO, false);
  }
  W.variller.forEach((b, i) => { if (!b.kirik && Math.hypot(b.x - r.x, b.z - r.z) < T.cap) varilVur(i, 3, r.sahip); });
  if (!r.sahip.test) { yapiPatlama(r, T, r.parca); topS.hasar(r.x, r.z, T.cap, T.duvar || 100); }
  heliS.patlama(r.sahip, r.x, r.y, r.z, T.cap, T.hasar, 'RPG');
}
setInterval(() => {
  const now = Date.now();
  for (let i = roketler.length - 1; i >= 0; i--) {
    const r = roketler[i], T = RT[r.tip]; let kalan = Math.min(.25, (now - r.an) / 1000), bitti = false, hedef = null; r.an = now;
    while (kalan > 0 && !bitti) {
      const dt = Math.min(.017, kalan); kalan -= dt; r.t += dt; r.v[1] -= .8 * dt;
      const hiz = r.t < .2 ? T.hiz * .3 : T.hiz * Math.min(1, .3 + (r.t - .2) * 2.5); // istemciyle aynı
      const l = Math.hypot(...r.v), d = { x: r.v[0] / l, y: r.v[1] / l, z: r.v[2] / l }, bas = { x: r.x, y: r.y, z: r.z }, yol = hiz * dt;
      let en = yol + .01;
      if (d.y < -.0001) en = Math.min(en, Math.max(0, bas.y / -d.y));
      en = W.agacaCarpma(bas, d, en);
      for (const b of W.variller) { if (b.kirik) continue; const c = W.silindir(bas, d, b.x, b.z, W.VR, 0, W.VH, en); if (c) en = c.m; }
      en = heliS.isin(r.sahip, bas, d, en);
      for (const q of hedefler()) {
        if (q.olu || q === r.sahip) continue;
        const c = W.silindir(bas, d, q.x, q.z, en_(q, .5), q.y - GOZ, q.y - GOZ + boy(q), en); if (c) { en = c.m; hedef = q; }
      }
      bitti = en < yol; const git = bitti ? en : yol;
      if (bitti && !hedef) r.parca = yapilar.isin(bas, d, git + .05).p;
      r.x += d.x * git; r.y += d.y * git; r.z += d.z * git;
      if (r.t > 8) bitti = true;
    }
    if (bitti) { roketler.splice(i, 1); roketPatla(r, hedef); }
  }
}, 33);
function topIsin(sahip, bas, d, yol) {
    let en = yol + .01, hedef = null;
    if (d.y < -.0001) en = Math.min(en, Math.max(0, bas.y / -d.y));
    en = W.agacaCarpma(bas, d, en);
    for (const b of W.variller) { if (b.kirik) continue; const c = W.silindir(bas, d, b.x, b.z, W.VR, 0, W.VH, en); if (c) en = c.m; }
    for (const q of hedefler()) { if (q.olu || q === sahip) continue; const c = W.silindir(bas, d, q.x, q.z, en_(q, .6), q.y - GOZ, q.y - GOZ + boy(q), en); if (c) { en = c.m; hedef = q; } }
    const hv = heliS.isin(sahip, bas, d, en); if (hv < en) { en = hv; hedef = null; }
    return { m: en, hedef };
  }
function topPatlama(sahip, x, y, z, cap, hasar, duvar, hedef, ad = 'Flak 88') {
    for (const q of hedefler()) {
      if (q.olu) continue;
      const u = q === hedef ? 0 : Math.hypot(q.x - x, q.y - .75 - y, q.z - z);
      if (u > cap || q !== hedef && siperde(x, y, z, q)) continue;
      vur(sahip, q, Math.round(hasar * (1 - .75 * u / cap) * (q === sahip ? .5 : 1)), ad, false);
    }
    W.variller.forEach((b, i) => { if (!b.kirik && Math.hypot(b.x - x, b.z - z) < cap) varilVur(i, 3, sahip); });
    if (!sahip.test) yapiPatlama({ x, y, z }, { cap, duvar });
    heliS.patlama(sahip, x, y, z, cap, hasar, ad);
  }
// ---- Flak 88 topu ----
const topS = require('./top')({
  herkese: m => herkese(m), gonder: (w, m) => gonder(w, m), kasa: s => kasa(s), yeter: (p, u) => yeter(p, u), harca: (p, u) => harca(p, u),
  envYolla: p => envYolla(p), uyar: (p, y) => yapiUyar(p, y), kirlet: () => { degisti = true; }, get oyuncular() { return oyuncular; },
  uygun: (x, z) => Math.abs(x) < W.S - 5 && Math.abs(z) < W.S - 5 && !SN.icinde(x, z, 2) && !EV.yakin(istasyonlar, x, z, 22),
  isin: (...a) => topIsin(...a), patlama: (...a) => topPatlama(...a)
});
// ---- FIM-92 Stinger ----
const FUZE_NO = SILAH.findIndex(s => s.sinif === 'fuze');
const fuzeS = require('./fuze')({
  herkese: m => herkese(m), kasa: s => kasa(s), yeter: (p, u) => yeter(p, u), harca: (p, u) => harca(p, u), envYolla: p => envYolla(p),
  uyar: (p, y) => yapiUyar(p, y), kirlet: () => { degisti = true; }, get oyuncular() { return oyuncular; }, silahVar: p => silahVar(p, FUZE_NO),
  isin: (...a) => topIsin(...a), patlama: (...a) => topPatlama(...a), topHasar: (...a) => topS.hasar(...a), hava: n => heliS.hedef(n)
});
// ---- Apache helikopteri ve test alanı ----
const TEST = { x: 1100, z: 1100 };
function pistBul(x, z) {
  for (let i = 0; i < 200; i++) { const a = i * 2.4, u = i * 3, px = x + Math.cos(a) * u, pz = z + Math.sin(a) * u; if (!SN.icinde(px, pz, 14) && !EV.yakin(istasyonlar, px, pz, 30) && W.agacaCarpma({ x: px - 8, y: 1.65, z: pz }, { x: 1, y: 0, z: 0 }, 16) >= 16) return [px, pz]; }
  return [x, z];
}
let heliS_ = null;
const heliS = {
  get s() { return heliS_ || (heliS_ = require('./heli')({
    herkese: m => herkese(m), gonder: (w, m) => gonder(w, m), uyar: (p, y) => yapiUyar(p, y), get oyuncular() { return oyuncular; }, get bombalar() { return bombalar; },
    test: TEST, S: W.S, pistler: [pistBul(30, 40), pistBul(-420, 380)], isin: (...a) => topIsin(...a), patlama: (...a) => topPatlama(...a), v1Patla: id => { const b = bombalar.get(id); if (b) v1Patla(id, b); },
    oldur: (atan, p, sebep) => { p.koruma = 0; const o = p.hile.olumsuz; p.hile.olumsuz = false; vur(atan, p, 999, sebep, false); p.hile.olumsuz = o; }
  })); },
  istek: (p, m) => heliS.s.istek(p, m), liste: () => heliS.s.liste(), isin: (...a) => heliS.s.isin(...a), patlama: (...a) => heliS.s.patlama(...a), hedef: n => heliS.s.hedef(n), birak: p => heliS.s.birak(p)
};
setImmediate(() => heliS.s);

function atis(p, m) {
  const s = SILAH[m.w]; if (!s || p.olu || p.el || s.sinif === 'roket' || s.sinif === 'fuze' || !silahVar(p, m.w)) return;
  if (!Array.isArray(m.o) || m.o.length !== 3 || !m.o.every(sayi)) return;
  if (!Array.isArray(m.d) || m.d.length < 1 || m.d.length > s.sacma) return;
  const bas = { x: m.o[0], y: m.o[1], z: m.o[2] };
  if (Math.hypot(bas.x - p.x, bas.y - p.y, bas.z - p.z) > 5) return;
  // hız ve şarjör denetimi (ağ dalgalanmasına pay bırakır)
  const now = Date.now(), k = p.mermi[m.w], ara = s.ara * 1000;
  if (now - k.t >= s.dol * 700) k.n = 0;
  k.sira = Math.max((k.sira || 0) + ara, now - ara);
  if (k.sira > now + Math.max(150, ara * .5) || (k.n >= s.boy && !p.hile.mermi)) { k.sira -= ara; return; }
  k.n++; k.t = now; p.koruma = 0;
  const an = sayi(m.rt) ? Math.max(now - 500, Math.min(now, m.rt)) : now;
  const son = [], hasarlar = new Map();
  for (const v of m.d) {
    if (!Array.isArray(v) || v.length !== 3 || !v.every(sayi)) continue;
    const l = Math.hypot(...v); if (l < .5 || l > 1.5) continue;
    const d = { x: v[0] / l, y: v[1] / l, z: v[2] / l };
    let en = Math.min(d.y < -.001 ? bas.y / -d.y : Infinity, 600);
    en = W.agacaCarpma(bas, d, en);
    let varil = -1, hedef = null, kafa = false;
    for (let i = 0; i < W.variller.length; i++) {
      const b = W.variller[i]; if (b.kirik) continue;
      const c = W.silindir(bas, d, b.x, b.z, W.VR, 0, W.VH, en); if (c) { en = c.m; varil = i; }
    }
    for (const q of hedefler()) {
      if (q === p || q.olu) continue;
      const g = gecmisKonum(q, an), ayak = g.y - GOZ;
      const c = W.silindir(bas, d, g.x, g.z, en_(q, .4), ayak, ayak + boy(q), en);
      if (c) { en = c.m; hedef = q; varil = -1; kafa = !q.uyuyan && c.y > ayak + 1.48; }
    }
    son.push([+(bas.x + d.x * en).toFixed(2), +(bas.y + d.y * en).toFixed(2), +(bas.z + d.z * en).toFixed(2)]);
    if (hedef) { const h = hasarlar.get(hedef) || { h: 0, kafa: false }; h.h += Math.round(s.hasar * (kafa ? 1.7 : 1)); h.kafa = h.kafa || kafa; hasarlar.set(hedef, h); }
    else if (varil >= 0) varilVur(varil, s.hasar >= 70 ? 3 : 1, p);
  }
  const paket = JSON.stringify({ t: 'atis', id: p.id, w: m.w, son });
  for (const q of oyuncular.values()) if (q !== p && q.ws.readyState === 1 && Math.hypot(q.x - p.x, q.z - p.z) < (oyuncular.size > 30 ? 300 : 700)) q.ws.send(paket);
  for (const [q, h] of hasarlar) vur(p, q, h.h, m.w, h.kafa);
}
let skorBekliyor = null;
function skorGonder() {
  if (skorBekliyor) return;
  skorBekliyor = setTimeout(() => { skorBekliyor = null; skorYolla(); }, oyuncular.size > 30 ? 1000 : 0);
}
function skorYolla() {
  herkese({ t: 'skor', l: [...oyuncular.values()].map(p => [p.id, p.ad, p.kill, p.olum]), max: MAX });
}

function duvardanGecti(p, m) {
  const dx = m.x - p.x, dz = m.z - p.z, l = Math.hypot(dx, dz); if (l < .05) return false;
  return !!yapilar.isin({ x: p.x, y: Math.max(p.y, m.y) - .6, z: p.z }, { x: dx / l, y: 0, z: dz / l }, l).p;
}
// ---- benzinlikler ve sandıklar ----
const EV = require('./benzin');
const istasyonlar = [];
const SN = require('./santral');
// sandık yeri: s = -1 santraldeki sandık
const sandikYeri = q => q.s < 0 ? SN.sandik[q.k] : EV.dunya(istasyonlar[q.s], ...EV.NOKTA[q.k]);
{
  const uygun = (s) => {
    for (let lx = -13; lx <= 20; lx += 3) for (let lz = -10; lz <= 11; lz += 3) { const [x, z] = EV.dunya(s, lx, lz); if (W.yolUstu(x, z) || Math.abs(x) > W.S - 5 || Math.abs(z) > W.S - 5) return false; }
    return ![...W.agaclar, ...W.variller].some(a => { if (Math.hypot(a.x - s[0], a.z - s[1]) > 30) return false; const [lx, lz] = EV.yerel(s, a.x, a.z); return lx > -14 && lx < 21 && lz > -11 && lz < 12; });
  };
  const adaylar = [];
  for (const yol of W.YOLLAR) for (let i = 2; i < yol.length - 2; i++) {
    const a = yol[i - 1], b = yol[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const yan of [1, -1]) {
      const nx = -(b[1] - a[1]) / L * yan, nz = (b[0] - a[0]) / L * yan;
      adaylar.push([+(yol[i][0] + nx * 30).toFixed(1), +(yol[i][1] + nz * 30).toFixed(1), +Math.atan2(nz, -nx).toFixed(3)]);
    }
  }
  adaylar.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  for (const s of adaylar) { // ikisi merkeze yakın, diğerleri yollara yayılır
    if (istasyonlar.length >= 14) break;
    if (!EV.yakin(istasyonlar, s[0], s[1], istasyonlar.length < 2 ? 150 : 450) && uygun(s)) istasyonlar.push(s);
  }
}
const sandiklar = new Map(); // id -> {s, k, loot}
let sonSandik = 0; const yenileme = new Set();
const sec = l => l[Math.random() * l.length | 0];
// rastgele silah parçası
function parcaUret(n) { const l = {}; while (n-- > 0) { const a = sec(C.PARCA); l[a] = (l[a] || 0) + 1; } return l; }
function lootUret() {
  const l = { kaynak: {} };
  for (const [a, en, cok] of [['odun', 50, 200], ['tas', 30, 120], ['metal', 30, 100], ['kukurt', 20, 80]]) if (Math.random() < .6) l.kaynak[a] = en + (Math.random() * (cok - en) | 0);
  if (!Object.keys(l.kaynak).length) l.kaynak.odun = 100;
  Object.assign(l.kaynak, parcaUret(1 + (Math.random() * 3 | 0)));
  for (const [a, oran] of [['konserve', .6], ['matara', .6], ['bandaj', .4], ['hap', .2], ['kit', .12]]) if (Math.random() < oran) l.kaynak[a] = 1 + (a === 'konserve' || a === 'matara' ? Math.random() * 2 | 0 : 0);
  if (Math.random() < .2) l.silah = +sec(Object.keys(C.SILAH_TARIF)); // %20 silah
  if (Math.random() < .3) l.roket = [Math.random() * C.ROKET_TARIF.length | 0, 1 + (Math.random() * 2 | 0)]; // %30 roket
  return l;
}
const lootYazi = l => [l.silah != null ? SILAH[l.silah].ad : '', l.roket ? l.roket[1] + ' roket' : '', ...Object.entries(l.kaynak).map(([a, n]) => n + ' ' + C.KAYNAK[a])].filter(Boolean).join(', ');
function sandikDoldur(s) {
  for (const [id, q] of sandiklar) if (q.s === s) sandiklar.delete(id);
  const bos = (s < 0 ? SN.sandik : EV.NOKTA).map((_, i) => i);
  for (let n = s < 0 ? 5 + (Math.random() * 3 | 0) : 1 + (Math.random() * 3 | 0); n > 0; n--) sandiklar.set(++sonSandik, { s, k: bos.splice(Math.random() * bos.length | 0, 1)[0], loot: lootUret() });
}
istasyonlar.forEach((_, s) => sandikDoldur(s));
sandikDoldur(-1);
function eksikSandik() { // kayıttan dönerken boş kalan yerler 5 dakikada dolar
  for (const s of [-1, ...istasyonlar.keys()]) if (![...sandiklar.values()].some(q => q.s === s) && !yenileme.has(s)) { yenileme.add(s); setTimeout(() => { yenileme.delete(s); sandikDoldur(s); sandikYay(s); }, 300000); }
}
// içerik yalnızca kodlu oyunculara gider
const sandikListe = (p, s) => [...sandiklar].filter(([, q]) => s === undefined || q.s === s).map(([id, q]) => [id, q.s, q.k, p.yetki ? lootYazi(q.loot) : '']);
const sandikYay = s => { for (const p of oyuncular.values()) gonder(p.ws, { t: 'sandik', s, l: sandikListe(p, s) }); };
function sandikBak(p, m) { // yanındaki sandığın içini gösterir
  const q = sandiklar.get(m.id); if (!q || p.olu || Date.now() - (p.bakT || 0) < 300) return;
  const [x, z] = sandikYeri(q); if (Math.hypot(p.x - x, p.z - z) > 3.5 || p.y > 4) return;
  p.bakT = Date.now(); const l = q.loot;
  gonder(p.ws, { t: 'icerik', id: m.id, l: [l.silah != null ? '🔫 ' + SILAH[l.silah].ad + (silahVar(p, l.silah) ? ' (sende var → 150 Metal)' : '') : '', l.roket ? '🚀 ' + l.roket[1] + ' × roket ' + require('./silah-veri').ROKET_TIPI[l.roket[0]].ad : '', ...Object.entries(l.kaynak).map(([a, n]) => n + ' ' + C.KAYNAK[a])].filter(Boolean) });
}
function sandikAc(p, m) {
  const q = sandiklar.get(m.id); if (!q || p.olu || p.el || Date.now() - (p.sandikT || 0) < 400) return;
  const [x, z] = sandikYeri(q); if (Math.hypot(p.x - x, p.z - z) > 3.5 || p.y > 4) return;
  p.sandikT = Date.now(); sandiklar.delete(m.id);
  const l = q.loot, k = kasa(p.s), ver = { ...l.kaynak }, adlar = [];
  if (l.silah != null) { if (silahVar(p, l.silah)) ver.metal = (ver.metal || 0) + 150; else { k.s.push(l.silah); adlar.push(SILAH[l.silah].ad); } }
  if (l.roket) { k.r[l.roket[0]] = Math.min(20, k.r[l.roket[0]] + l.roket[1]); adlar.push(l.roket[1] + ' roket'); }
  kaynakVer(p, ver);
  if (adlar.length) gonder(p.ws, { t: 'bilgi', yazi: '📦 Sandıktan: ' + adlar.join(', ') });
  sandikYay(q.s);
  if (!yenileme.has(q.s)) { yenileme.add(q.s); setTimeout(() => { yenileme.delete(q.s); sandikDoldur(q.s); sandikYay(q.s); }, +process.env.LOOT_MS || 300000); }
}

// ---- madenler ----
const madenler = [];
{
  let t = 97; const rnd = () => (t = (t * 16807) % 2147483647) / 2147483647;
  for (const [adet, yari] of [[90, 220], [600, W.S - 20]]) for (let n = 0, d = 0; n < adet && d < adet * 20; d++) {
    const x = +((rnd() * 2 - 1) * yari).toFixed(1), z = +((rnd() * 2 - 1) * yari).toFixed(1);
    if (W.yolUstu(x, z) || EV.yakin(istasyonlar, x, z, 24) || SN.icinde(x, z, 4) || W.agaclar.some(a => Math.hypot(a.x - x, a.z - z) < 3) || madenler.some(m => Math.hypot(m.x - x, m.z - z) < 8)) continue;
    madenler.push({ x, z, tur: n++ % 3, can: 5 });
  }
}
function kaz(p, m) {
  if (p.olu || p.el || Date.now() - (p.agacT || 0) < 550) return;
  const q = madenler[m.i]; if (!Number.isInteger(m.i) || !q || q.can <= 0 || Math.hypot(q.x - p.x, q.z - p.z) > 3.8 || p.y > 4) return;
  p.agacT = Date.now(); p.koruma = 0; q.can--;
  kaynakVer(p, { [C.MADEN[q.tur].kaynak]: C.MADEN[q.tur].n });
  if (q.can > 0) return;
  herkese({ t: 'maden', i: m.i, kirik: 1 });
  setTimeout(() => { q.can = 5; herkese({ t: 'maden', i: m.i, kirik: 0 }); }, 120000);
}
function craft(p, m) {
  if (p.olu || Date.now() - (p.craftT || 0) < 250) return;
  const roketMi = m.tur === 'roket', ucret = (roketMi ? C.ROKET_TARIF : C.SILAH_TARIF)[m.i];
  if (!Number.isInteger(m.i) || !ucret) return;
  const k = kasa(p.s);
  if (roketMi ? k.r[m.i] >= 20 : silahVar(p, m.i)) return yapiUyar(p, roketMi ? 'Daha fazla taşıyamazsın' : 'Bu silah sende var');
  if (!yeter(p, ucret)) return yapiUyar(p, 'Kaynak yetmiyor');
  p.craftT = Date.now();
  if (roketMi) k.r[m.i]++; else k.s.push(m.i);
  degisti = true; harca(p, ucret); envYolla(p);
}
// ---- lobi kodları: her kod ilk kullanan cihaza bağlanır ----
const denemeler = new Map(); // ip -> [zaman]
function kodKontrol(ip, cihaz, kod) {
  const sade = String(kod || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (sade) {
    const now = Date.now(), l = (denemeler.get(ip) || []).filter(t => now - t < 600000);
    const h = crypto.createHash('sha256').update(sade).digest('hex');
    if (l.length >= 5) return { hata: 'Çok fazla yanlış kod, 10 dakika bekle' };
    if (!Object.prototype.hasOwnProperty.call(KODLAR, h)) { denemeler.set(ip, [...l, now]); return { ...kodKontrol(ip, cihaz), hata: 'Kod yanlış' }; }
    if (!yuklendi) return { hata: 'Kayıtlar yükleniyor, biraz sonra tekrar dene' };
    if (bagli.has(h) && bagli.get(h) !== cihaz) return { ...kodKontrol(ip, cihaz), hata: 'Bu kod başka bir cihazda kullanılmış' };
    if (!bagli.has(h)) { bagli.set(h, cihaz); degisti = true; kaydet(); }
    return { yetki: KODLAR[h] };
  }
  const l = [...bagli].filter(([h, c]) => c === cihaz && KODLAR[h]).map(([h]) => KODLAR[h]);
  return { yetki: l.includes('admin') ? 'admin' : l[0] || null };
}
// ---- kumandalı V-1 bombası (yalnızca kodlu oyuncular) ----
const bombalar = new Map(); // sahip id -> bomba
const yuvarla = v => +v.toFixed(2);
function v1(p, m) {
  if (!p.yetki) return;
  let b = bombalar.get(p.id);
  if (m.a === 'at') {
    if (b || p.olu || bombalar.size >= 5 || Date.now() - (p.v1T || 0) < 3000 || !sayi(m.yaw)) return;
    bombalar.set(p.id, b = { p, x: p.x - Math.sin(m.yaw) * 8, y: p.y + 12, z: p.z - Math.cos(m.yaw) * 8, yaw: m.yaw, pit: 0, hiz: 30, t: Date.now(), an: Date.now() });
    p.koruma = 0; v1Yolla(p.id, b);
    herkese({ t: 'bilgi', yazi: '⚠ V-1 bombası havalandı!' });
  } else if (!b) return;
  else if (m.a === 'patlat') v1Patla(p.id, b);
  else if ([m.yaw, m.pit, m.hiz].every(sayi)) { b.yaw = m.yaw; b.pit = Math.max(-1.3, Math.min(1.3, m.pit)); b.hiz = Math.max(10, Math.min(150, m.hiz)); }
}
function v1Yolla(id, b) { herkese({ t: 'v1d', id, x: yuvarla(b.x), y: yuvarla(b.y), z: yuvarla(b.z), yaw: yuvarla(b.yaw), pit: yuvarla(b.pit), hiz: b.hiz }); }
function v1Patla(id, b) {
  bombalar.delete(id); b.p.v1T = Date.now();
  herkese({ t: 'v1p', id, x: yuvarla(b.x), y: yuvarla(Math.max(0, b.y)), z: yuvarla(b.z) });
  const cap = 50;
  for (const q of hedefler()) {
    const u = Math.hypot(q.x - b.x, q.y - .75 - b.y, q.z - b.z);
    if (q !== b.p && !q.olu && u < cap) vur(b.p, q, Math.round(500 * (1 - .75 * u / cap)), 'V-1 Bombası', false);
  }
  W.variller.forEach((v, i) => { if (!v.kirik && Math.hypot(v.x - b.x, v.z - b.z) < cap) varilVur(i, 3, b.p); });
  yapiPatlama({ x: b.x, y: b.y, z: b.z }, { cap, duvar: 2500 });
  topS.hasar(b.x, b.z, cap, 2500);
  heliS.patlama(b.p, b.x, b.y, b.z, cap, 500, 'V-1');
}
setInterval(() => {
  const now = Date.now();
  for (const [id, b] of bombalar) {
    if (!oyuncular.has(id)) { bombalar.delete(id); herkese({ t: 'v1p', id, sil: 1 }); continue; }
    const dt = Math.min(.2, (now - b.an) / 1000); b.an = now;
    const d = { x: -Math.sin(b.yaw) * Math.cos(b.pit), y: Math.sin(b.pit), z: -Math.cos(b.yaw) * Math.cos(b.pit) }, yol = b.hiz * dt;
    let en = W.agacaCarpma(b, d, yol + 1.5), carpti = en < yol + 1.5;
    for (const q of oyuncular.values()) { if (q === b.p || q.olu) continue; const c = W.silindir(b, d, q.x, q.z, 1.5, q.y - GOZ - 1, q.y + 1, yol + 1); if (c) { en = Math.min(en, c.m); carpti = true; } }
    const git = Math.min(yol, en);
    b.x += d.x * git; b.y += d.y * git; b.z += d.z * git;
    if (carpti || b.y <= .6 || Math.abs(b.x) > W.S || Math.abs(b.z) > W.S || now - b.t > 60000) { b.y = Math.max(.6, b.y); v1Patla(id, b); }
    else { b.y = Math.min(200, b.y); v1Yolla(id, b); }
  }
}, 66);
const HILELER = ['lut', 'esp', 'aim', 'olumsuz', 'kaynak', 'mermi', 'hiz', 'uc'];
function hile(p, m) {
  if (!p.yetki) return;
  if (m.ad === 'hepsi') { // bütün silahlar ve roketler
    const k = kasa(p.s); k.s = SILAH.map((s, i) => i).slice(1); k.r = k.r.map(() => 20);
    k.odun = k.tas = k.metal = k.kukurt = 99999; for (const a of C.PARCA) k[a] = 999; k.mermi = 10; k.fuze = C.FUZE_EN; degisti = true; return envYolla(p);
  }
  if (!HILELER.includes(m.ad)) return;
  p.hile[m.ad] = !!m.a; gonder(p.ws, { t: 'hile', ad: m.ad, a: !!m.a });
}
const isle = {
  kaz, craft, hile, v1, heli: (p, m) => heliS.istek(p, m), sandikAc, sandikBak, at: esyaAt, canta: cantaAl, kullan, top: (p, m) => { if (!(p.test && m.a === 'koy')) topS.istek(p, m); }, fuze: (p, m) => fuzeS.istek(p, m),
  yap: (p, m) => { if (!p.test) yap(p, m); }, yukselt, yik, kapiAc, agacKes, insaMod,
  konum(p, m) {
    if (p.olu || m.sira !== p.sira) return;
    if (p.heli) { if (sayi(m.yaw)) p.yaw = m.yaw; return; }
    if (![m.x, m.y, m.z, m.yaw, m.pit].every(sayi)) return;
    const now = Date.now();
    p.pay = Math.min(p.hile.hiz ? 45 : 20, p.pay + (now - p.son) / 1000 * (p.hile.hiz ? 24 : 11)); p.son = now;
    const yol = Math.hypot(m.x - p.x, m.z - p.z);
    if (yol > p.pay || Math.abs(m.x) > W.S + 1 || Math.abs(m.z) > W.S + 1 || m.y < 1.6 || (m.y > (p.hile.uc ? 120 : 16) && m.y > p.y) || duvardanGecti(p, m)) {
      p.sira++; gonder(p.ws, { t: 'duzelt', x: p.x, y: p.y, z: p.z, sira: p.sira }); return;
    }
    p.pay -= yol;
    p.x = m.x; p.y = m.y; p.z = m.z; p.yaw = m.yaw; p.pit = Math.max(-1.3, Math.min(1.3, m.pit));
    if (Number.isInteger(m.w) && SILAH[m.w]) p.w = m.w;
    p.dolduruyor = !!m.r;
  },
  atis, roket,
  vurus(p, m) { // yakın dövüş: menzil ve yön sunucuda denetlenir
    const s = SILAH[m.w], now = Date.now();
    if (!s || s.sinif !== 'yakin' || p.olu || p.el || !sayi(m.yaw) || now - (p.vurusT || 0) < s.ara * 800) return;
    p.vurusT = now; p.koruma = 0;
    const sn = Math.sin(m.yaw), cs = Math.cos(m.yaw);
    const uzaklik = (x, z, r) => { const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); return l < s.menzil + r && (-sn * dx - cs * dz) / (l || 1) > .4 ? l : Infinity; };
    let hedef = null, en = Infinity;
    for (const q of hedefler()) {
      if (q === p || q.olu || Math.abs(q.y - p.y) > 1.6) continue;
      const l = uzaklik(q.x, q.z, .6); if (l < en && W.agacaCarpma(p, { x: (q.x - p.x) / (l || 1), y: 0, z: (q.z - p.z) / (l || 1) }, l) >= l) { en = l; hedef = q; }
    }
    herkese({ t: 'atis', id: p.id, w: m.w, son: [] });
    if (hedef) return vur(p, hedef, s.hasar, m.w, false);
    const i = W.variller.findIndex(v => !v.kirik && uzaklik(v.x, v.z, W.VR) < Infinity);
    if (i >= 0) varilVur(i, s.hasar >= 50 ? 2 : 1);
  },
  al(p, m) {
    const h = hurdalar.get(m.id);
    if (!h || p.olu || p.el || Math.hypot(h.x - p.x, h.z - p.z) > 4.5) return;
    hurdalar.delete(m.id); p.el = true; herkese({ t: 'hurda-', id: m.id }); gonder(p.ws, { t: 'aldin' });
  },
  birak(p) { elindekiniBirak(p); },
  sohbet(p, m) {
    const now = Date.now(); if (now - (p.sohbetT || 0) < 800) return;
    const yazi = String(m.yazi || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
    if (!yazi) return; p.sohbetT = now;
    if (yazi.startsWith('/')) return komut(p, yazi); p.sonMesajlar = [...(p.sonMesajlar || []), yazi].slice(-5); herkese({ t: 'sohbet', id: p.id, ad: p.ad, yazi });
  },
  sikayet(p, m) {
    const hedef = oyuncular.get(m.id), now = Date.now();
    if (!hedef || hedef === p || now - (p.sikayetT || 0) < 10000) return;
    p.sikayetT = now;
    // Şikâyetler sunucu kayıtlarına (Render → Logs) düşer
    console.log('SIKAYET', JSON.stringify({ zaman: new Date(now).toISOString(), eden: p.ad, edilen: hedef.ad, mesajlar: hedef.sonMesajlar || [] }));
  },
  ping(p, m) { gonder(p.ws, { t: 'pong', c: m.c, s: Date.now() }); }
};

// ---- yönetici: sohbete /admin ŞİFRE yaz; sonra /at isim, /yasakla isim, /affet ----
const yasakli = new Set(String(process.env.YASAKLI || '').split(',').map(s => s.trim()).filter(Boolean));
const ADMIN = process.env.ADMIN_SIFRE || '';
function komut(p, yazi) {
  const [k, ...kalan] = yazi.slice(1).split(' '), ad = kalan.join(' ').trim();
  const bildir = t => gonder(p.ws, { t: 'bilgi', yazi: t });
  if (k === 'admin') {
    const now = Date.now(); if (now - (p.denemeT || 0) < 5000) return bildir('Biraz bekle');
    p.denemeT = now;
    if (ADMIN.length >= 6 && ad === ADMIN) { p.admin = true; return bildir('Yönetici oldun: /at isim · /yasakla isim · /affet'); }
    return bildir('Olmadı');
  }
  if (!p.admin) return bildir('Bilinmeyen komut');
  if (k === 'kodsifirla') { bagli.clear(); degisti = true; return bildir('Kod bağlantıları silindi'); }
  if (k === 'temizle') { yapilar.temizle(); degisti = true; herkese({ t: 'yapitemiz' }); return bildir('Tüm yapılar silindi'); }
  if (k === 'wipe') { if (ad !== 'onay') return bildir('Evler ve malzemeler silinecek. Emin isen: /wipe onay'); if (!yuklendi) return bildir('Kayıtlar henüz yüklenmedi'); wipeYap(); return bildir('Wipe tamam'); }
  if (k === 'affet') { yasakli.clear(); return bildir('Yasaklar kaldırıldı'); }
  if (k !== 'at' && k !== 'yasakla') return bildir('Bilinmeyen komut');
  const h = [...oyuncular.values()].find(q => q.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'));
  if (!h || h === p) return bildir('Oyuncu bulunamadı: ' + ad);
  if (k === 'yasakla') { yasakli.add(h.ip); console.log('YASAK', h.ad, h.ip); }
  gonder(h.ws, { t: 'atildi', yazi: k === 'at' ? 'Sunucudan atıldın' : 'Sunucudan yasaklandın' });
  h.ws.close(); herkese({ t: 'bilgi', yazi: h.ad + (k === 'at' ? ' atıldı' : ' yasaklandı') });
}
function uyuyanlar() {
  return uyuyanKayitlar().map(([, k]) => [...k.poz, k.ad]);
}
const uyuyanYay = () => herkese({ t: 'uyuyanlar', l: uyuyanlar() });
if (YEDEK_ANAHTAR) {
  let son = '';
  setInterval(() => {
    if (!yuklendi || ![...oyuncular.values()].some(p => !p.test)) return;
    const v = veriHali(), oz = JSON.stringify({ ...v, z: 0 });
    if (oz !== son) { son = oz; yedek = { t: 'yedek', v: sifrele(v) }; for (const p of oyuncular.values()) p.yedekYok = true; }
    for (const p of oyuncular.values()) if (!p.test && yedek && p.yedekYok !== false) { p.yedekYok = false; gonder(p.ws, yedek); }
  }, +process.env.YEDEK_MS || 20000);
}
// ücretsiz Render 15 dakika boş kalınca uyuyup dosyaları siler: kendini uyanık tut
if (process.env.RENDER_EXTERNAL_URL) setInterval(() => fetch(process.env.RENDER_EXTERNAL_URL + '/api/servers').catch(() => {}), 600000);
function ayril(p) {
  if (!oyuncular.has(p.id)) return;
  elindekiniBirak(p); yerKaydet(p); degisti = true; if (p.heli) heliS.birak(p); if (p.test) kasalar.delete(p.s); oyuncular.delete(p.id); sonHal.delete(p.id);
  uyuyanYay();
  herkese({ t: 'bilgi', yazi: p.ad + ' ayrıldı' }); herkese({ t: 'cikti', id: p.id }); skorGonder();
}
function katil(ws, m) {
  if (yasakli.has(ws.ip)) { gonder(ws, { t: 'atildi', yazi: 'Bu sunucudan yasaklısın' }); ws.close(); return null; }
  const anahtar = typeof m.anahtar === 'string' && /^[a-z0-9]{8,40}$/.test(m.anahtar) ? m.anahtar : crypto.randomBytes(12).toString('hex');
  const cihaz = crypto.createHash('sha1').update(anahtar).digest('hex').slice(0, 10);
  for (const q of [...oyuncular.values()]) if (q.cihaz === cihaz) {
    ayril(q); gonder(q.ws, { t: 'atildi', yazi: 'Bu cihazdan tekrar girildi' }); q.ws.close();
  }
  if (oyuncular.size >= MAX) { gonder(ws, { t: 'dolu', max: MAX }); ws.close(); return null; }
  let ad = String(m.ad || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Oyuncu';
  const kullanilan = new Set([...oyuncular.values()].map(p => p.ad));
  for (let i = 2, kok = ad; kullanilan.has(ad); i++) ad = kok + ' ' + i;
  const p = { id: ++sonId, ws, ikili: m.v === 2, etkin: Date.now(), ip: ws.ip, ad, yaw: 0, pit: 0, w: 0, kill: 0, olum: 0, el: false, sira: 0, hile: {} };
  p.s = p.cihaz = cihaz;
  const kk = kodKontrol(p.ip, p.s, m.kod); p.yetki = kk.yetki || null; p.admin = p.yetki === 'admin';
  if (m.test) { // test alanı: kalıcı olmayan ayrı envanter, hazır silahlar
    p.test = true; p.s = 'T' + p.id; p.hile = { mermi: true, olumsuz: true, kaynak: true };
    const k = yeniKasa(); k.s = SILAH.map((s, i) => i).slice(1);
    k.s.sort((a, b) => (SILAH[b].sinif === 'fuze') - (SILAH[a].sinif === 'fuze') || (SILAH[b].sinif === 'roket') - (SILAH[a].sinif === 'roket')); k.r = k.r.map(() => 20); k.fuze = C.FUZE_EN; kasalar.set(p.s, k);
  }
  const eski = !p.test && kasalar.get(p.s);
  if (eski && eski.poz && ![...oyuncular.values()].some(q => q.s === p.s)) p.devam = eski.poz;
  oyuncular.set(p.id, p);
  setImmediate(uyuyanYay);
  gonder(ws, {
    devam: !!p.devam, uyuyanlar: uyuyanlar(), cantalar: cantaListe(),
    yapilar: [...yapilar.hepsi.values()].map(acikHal), ben: p.s, envanter: kasa(p.s), craft: CRAFT_ACIK, yetki: p.yetki, kodHata: kk.hata,
    istasyonlar, sandiklar: sandikListe(p),
    madenler: madenler.map(q => [q.x, q.z, q.tur, q.can > 0 ? 0 : 1]),
    t: 'hosgeldin', id: p.id, ad, sunucu: AD, saat: Date.now(), wipeKalan: wipeZamani ? Math.max(0, wipeZamani - Date.now()) : 0,
    toplar: topS.liste(), heliler: heliS.liste(), test: !!p.test,
    variller: W.variller.flatMap((v, i) => v.kirik ? [i] : []),
    hurdalar: [...hurdalar].map(([id, h]) => [id, h.x, h.z])
  });
  dogur(p);
  herkese({ t: 'bilgi', yazi: ad + ' sunucuya katıldı' });
  skorGonder();
  return p;
}

const SAYFA = path.join(__dirname, 'index.html');
const etiket = veri => 'W/"' + crypto.createHash('sha1').update(veri).digest('hex').slice(0, 16) + '"';
// Sayfa buradan açılır ama oyun başka bir sunucuda oynanabilir: OYUN_SUNUCU ayarı
// ya da telefondaki sunucunun dakikada bir gönderdiği adres (3 dk ses gelmezse bırakılır)
const temizAdres = a => String(a || '').trim().replace(/[^\w.:/-]/g, '').slice(0, 200);
const SABIT_DIS = temizAdres(process.env.OYUN_SUNUCU);
let telefon = '', telefonZaman = 0, sayfa = null;
function sayfaHazirla() {
  const dis = telefon && Date.now() - telefonZaman < 180000 ? telefon : SABIT_DIS;
  if (sayfa && sayfa.dis === dis) return sayfa;
  let ham = fs.readFileSync(SAYFA);
  if (dis) ham = Buffer.from(ham.toString('utf8').replace('<script', () => `<script>window.OYUN_SUNUCU=${JSON.stringify(dis)}</script>\n<script`));
  return sayfa = { dis, ham, zip: require('zlib').gzipSync(ham), etag: etiket(ham) };
}
let denemeSon = 0;
function telefonKayit(req, res) {
  let govde = '';
  const bitir = kod => { res.writeHead(kod); res.end(); };
  req.on('data', d => { govde += d; if (govde.length > 1000) req.destroy(); });
  req.on('end', () => {
    let m; try { m = JSON.parse(govde); } catch (e) { return bitir(400); }
    const sifre = String(process.env.ADMIN_SIFRE || '');
    if (sifre.length < 6 || Date.now() - denemeSon < 2000) return bitir(429);
    if (!m || m.sifre !== sifre) { denemeSon = Date.now(); return bitir(403); }
    const adres = temizAdres(m.adres);
    if (!/^https:\/\/[\w.-]+$/.test(adres)) return bitir(400);
    telefon = adres; telefonZaman = Date.now(); bitir(204);
  });
}
const EKLER = {};
function dosyaVer(req, res, tur, ham, zipli, etag) {
  const baslik = { 'Content-Type': tur, 'Cache-Control': 'no-cache', ETag: etag };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, baslik); return res.end(); }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gz) baslik['Content-Encoding'] = 'gzip';
  res.writeHead(200, baslik); res.end(gz ? zipli : ham);
}
for (const ad of ['silah-veri.js', 'silah-model.js', 'kol-rig.js', 'rpg-veri.js', 'craft.js', 'v1-veri.js', 'benzin.js', 'benzin-veri.js', 'santral-veri.js', 'santral.js', 'top-ortak.js', 'flak-veri.js', 'kure-veri.js', 'komp-ikon.js', 'mermi-veri.js', 'fuze-veri.js', 'heli-veri.js', 'silah-ikon.js', 'gfx.js', 'ikonlar.js', 'arazi-veri.js', 'arazi.js', 'yapi.js', 'yapi-model.js']) {
  const ham = fs.readFileSync(path.join(__dirname, ad));
  EKLER['/' + ad] = [ham, require('zlib').gzipSync(ham), etiket(ham)];
}
const ACILIS = Date.now();
const web = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/servers') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify([{ ad: AD, oyuncu: oyuncular.size, max: MAX, yedekIste: bosAcildi && !!YEDEK_ANAHTAR, acilis: ACILIS }]));
  }
  if (url === '/api/yedek' && req.method === 'POST') {
    let t = ''; req.on('data', d => { t += d; if (t.length > 3e6) req.destroy(); });
    return req.on('end', () => { res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' }); res.end(yedekAl(t) ? 'ok' : 'yok'); });
  }
  if (url === '/api/oyun-sunucu' && req.method === 'POST') return telefonKayit(req, res);
  if (url === '/' || url === '/index.html') { const y = sayfaHazirla(); return dosyaVer(req, res, 'text/html; charset=utf-8', y.ham, y.zip, y.etag); }
  const DOSYA = { '/manifest.webmanifest': 'application/manifest+json', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png' };
  if (Object.prototype.hasOwnProperty.call(DOSYA, url)) {
    res.writeHead(200, { 'Content-Type': DOSYA[url] });
    return fs.createReadStream(path.join(__dirname, url.slice(1))).pipe(res);
  }
  if (EKLER[url]) return dosyaVer(req, res, 'text/javascript; charset=utf-8', ...EKLER[url]);
  if (url === '/kosullar') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return fs.createReadStream(path.join(__dirname, 'kosullar.html')).pipe(res);
  }
  if (url === '/gizlilik') {
    const posta = String(process.env.ILETISIM || '').replace(/[<>&"]/g, '');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'gizlilik.html'), 'utf8').replace('{{ILETISIM}}', posta || 'uygulamanın mağaza sayfasındaki geliştirici e-postası'));
  }
  const bag = path.join(__dirname, 'assetlinks.json');
  if (url === '/.well-known/assetlinks.json' && fs.existsSync(bag)) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return fs.createReadStream(bag).pipe(res);
  }
  res.writeHead(404); res.end();
});

// hareketsiz kalanlar yer ve trafik tutmasın: AFK_DK dakika (0 = kapalı)
const AFK_MS = Math.max(0, Number(process.env.AFK_DK ?? 10) || 0) * 60000;
function hareketIzi(p, m) {
  if (m.t === 'konum') { // konum sürekli gelir; yalnızca gerçekten değişince say
    const iz = [m.x, m.z, m.yaw, m.pit].join();
    if (iz === p.iz) return;
    p.iz = iz;
  }
  p.etkin = Date.now();
}
if (AFK_MS) setInterval(() => {
  for (const p of oyuncular.values()) if (Date.now() - p.etkin > AFK_MS) {
    gonder(p.ws, { t: 'atildi', yazi: 'Uzun süre hareketsiz kaldığın için sunucudan çıkarıldın' }); p.ws.close();
  }
}, Math.min(10000, AFK_MS / 2));
const wss = new WebSocketServer({ server: web, path: '/ws', maxPayload: 4096, perMessageDeflate: false });
// kopmuş (yanıt vermeyen) bağlantılar hayalet oyuncu olarak kalmasın
setInterval(() => { for (const ws of wss.clients) { if (ws.canli === false) { ws.terminate(); continue; } ws.canli = false; ws.ping(); } }, 25000);
wss.on('connection', (ws, req) => {
  // Render gibi vekil sunucu arkasında gerçek adres bu başlıkta gelir
  ws.ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (wss.clients.size > MAX + 30) return ws.close();
  let p = null, say = 0, pencere = Date.now();
  ws.canli = true;
  const bekleme = setTimeout(() => { if (!p) ws.terminate(); }, 10000);
  ws.on('pong', () => { ws.canli = true; });
  ws.on('error', () => {});
  ws.on('message', veri => {
    const now = Date.now(); if (now - pencere > 1000) { pencere = now; say = 0; }
    if (++say > 80) return ws.terminate(); // mesaj yağmuru
    let m; try { m = JSON.parse(veri); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!p) { if (m.t === 'katil') p = katil(ws, m); return; }
    if (Object.prototype.hasOwnProperty.call(isle, m.t)) { hareketIzi(p, m); isle[m.t](p, m); }
  });
  ws.on('close', () => {
    clearTimeout(bekleme);
    if (p) ayril(p);
  });
  ws.canli = true; ws.on('pong', () => { ws.canli = true; });
});

// Konumlar: yeni istemciye oyuncu başına 13 bayt. 30 kişiyi geçince ayrıca uzaktakiler
// daha seyrek gider, kıpırdamayanlar ise yalnızca saniyede bir yenilenir.
let kare = 0;
const sonHal = new Map(); // id -> son paketlenen hal
const sinirla = (v, a, b) => v < a ? a : v > b ? b : v;
function paketle(e) {
  const b = Buffer.allocUnsafe(13);
  b.writeUInt16LE(e[0] & 65535, 0);
  for (let i = 0; i < 3; i++) b.writeInt16LE(sinirla(Math.round(e[1 + i] * 16), -32768, 32767), 2 + i * 2);
  b.writeUInt16LE(Math.round((((e[4] % 6.2832) + 6.2832) % 6.2832) / 6.2832 * 65535), 8);
  b.writeInt8(sinirla(Math.round(e[5] * 50), -127, 127), 10);
  b[11] = e[6]; b[12] = e[7];
  return b;
}
function durumGonder(now, l) {
  kare++;
  const kalabalik = l.length > 30;
  const bas = Buffer.allocUnsafe(9); bas[0] = 1; bas.writeDoubleLE(now, 1);
  const parca = l.map(paketle);
  const degisen = l.map((e, i) => { const h = parca[i].toString('latin1'), d = sonHal.get(e[0]) !== h; sonHal.set(e[0], h); return d; });
  const eskiYazi = [...oyuncular.values()].some(p => !p.ikili) ? JSON.stringify({ t: 'durum', s: now, l }) : null;
  for (const p of oyuncular.values()) {
    if (p.ws.readyState !== 1 || p.ws.bufferedAmount > 65536) continue;
    if (!p.ikili) { p.ws.send(eskiYazi); continue; }
    const sec = [bas];
    for (let i = 0; i < l.length; i++) {
      if (l[i][0] === p.id) continue;
      if (kalabalik && (kare + l[i][0]) % 15) { // saniyede bir herkes herkese gider
        if (!degisen[i]) continue;
        const u = (l[i][1] - p.x) ** 2 + (l[i][3] - p.z) ** 2;
        if ((kare + l[i][0]) % (u < 80 * 80 ? 1 : u < 350 * 350 ? 2 : 6)) continue;
      }
      sec.push(parca[i]);
    }
    if (sec.length > 1) p.ws.send(Buffer.concat(sec));
  }
}
setInterval(() => {
  const now = Date.now(), l = [];
  for (const p of oyuncular.values()) {
    p.gecmis.push({ t: now, x: p.x, y: p.y, z: p.z }); while (p.gecmis.length > 16) p.gecmis.shift();
    l.push([p.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), +p.pit.toFixed(2), p.w, (p.olu ? 1 : 0) | (p.el ? 2 : 0) | (p.dolduruyor ? 4 : 0) | (p.insa ? 8 : 0)]);
  }
  if (l.length) durumGonder(now, l);
}, TICK);
setInterval(() => { for (const ws of wss.clients) { if (!ws.canli) { ws.terminate(); continue; } ws.canli = false; ws.ping(); } }, 15000);

async function baslat() {
  for (let i = 0; i < 3 && !yuklendi; i++) { if (i) await new Promise(r => setTimeout(r, 2000)); await yukle(); }
  if (!yuklendi) { // oyun yine açılır, inşaat kayıt gelene kadar kapalı kalır
    const dene = setInterval(async () => {
      await yukle(); if (!yuklendi) return; clearInterval(dene);
      for (const p of yapilar.hepsi.values()) herkese({ t: 'yapiekle', y: acikHal(p), id: 0 });
      for (const p of oyuncular.values()) envYolla(p);
      herkese({ t: 'wipe', kalan: wipeZamani ? Math.max(0, wipeZamani - Date.now()) : 0 });
    }, 30000);
  }
  dinle();
}
const dinle = () => web.listen(PORT, () => {
  console.log(`${AD} çalışıyor (en fazla ${MAX} oyuncu)`);
  console.log(`Bu bilgisayardan:  http://localhost:${PORT}`);
  for (const list of Object.values(require('os').networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`Aynı ağdan:        http://${a.address}:${PORT}`);
});
baslat();
