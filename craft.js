// Kaynaklar, madenler ve craft tarifleri: hem oyun hem sunucu okur
(function (kok) {
  const KAYNAK = { odun: 'Odun', tas: 'Taş', metal: 'Metal', kukurt: 'Kükürt' };
  const SEVIYE_KAYNAK = ['odun', 'tas', 'metal']; // Ahşap, Taş, Metal yapı
  const BASLANGIC = { odun: 500, tas: 250, metal: 0, kukurt: 0 };
  // silah numarası -> ücret (0 = MK23 herkeste var)
  const SILAH_TARIF = { 1: { odun: 100, metal: 150 }, 2: { odun: 200, metal: 100 }, 3: { odun: 150, metal: 400 }, 4: { metal: 200 }, 5: { odun: 200, metal: 50 }, 6: { odun: 100, metal: 350 }, 7: { odun: 200, metal: 600 } };
  const ROKET_TARIF = [{ metal: 50, kukurt: 100 }, { metal: 75, kukurt: 150 }, { metal: 150, kukurt: 250 }, { metal: 75, kukurt: 175 }, { metal: 75, kukurt: 150 }];
  const MADEN = [{ ad: 'Taş', kaynak: 'tas', n: 40 }, { ad: 'Metal', kaynak: 'metal', n: 25 }, { ad: 'Kükürt', kaynak: 'kukurt', n: 25 }];
  const C = { KAYNAK, SEVIYE_KAYNAK, BASLANGIC, SILAH_TARIF, ROKET_TARIF, MADEN };
  if (typeof module !== 'undefined') module.exports = C; else kok.CRAFT = C;
})(this);
