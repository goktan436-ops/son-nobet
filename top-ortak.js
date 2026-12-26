// Flak 88: oyun ve sunucunun ortak değerleri
(function (kok) {
  const T = {
    UCRET: { metal: 1000, odun: 500, kukurt: 300 }, MERMI: { metal: 25, kukurt: 40 },
    DOLUM: 3500, HIZ: 170, G: .8, CAP: 11, HASAR: 260, DUVAR: 160, CAN: 700,
    PIVOT: 1.61, NAMLU: 4.1, PIT_AZ: -.08, PIT_COK: 1.2
  };
  T.yon = (yaw, pit) => [-Math.sin(yaw) * Math.cos(pit), Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
  if (typeof module !== 'undefined') module.exports = T; else kok.TOP = T;
})(this);
