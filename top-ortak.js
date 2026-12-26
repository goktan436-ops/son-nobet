// Flak 88: oyun ve sunucunun ortak değerleri
(function (kok) {
  const T = {
    UCRET: { metal: 800, odun: 400, kukurt: 200, boru: 4, plaka: 6, disli: 5, yay: 3 }, MERMI: { metal: 60, kukurt: 80, boru: 1 }, MERMI_EN: 10, YUKLEME: 2500,
    DOLUM: 3500, HIZ: 170, G: .8, CAP: 18, HASAR: 280, DUVAR: 160, CAN: 700,
    PIVOT: 1.61, NAMLU: 4.1, PIT_AZ: -.08, PIT_COK: 1.2
  };
  T.yon = (yaw, pit) => [-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
  if (typeof module !== 'undefined') module.exports = T; else kok.TOP = T;
})(this);
