// Kaynaklar, madenler ve craft tarifleri: hem oyun hem sunucu okur
(function (kok) {
  const KAYNAK = { odun: 'Odun', tas: 'Taş', metal: 'Metal', kukurt: 'Kükürt', yay: 'Yay', boru: 'Boru', plaka: 'Metal Plaka', disli: 'Dişli', konserve: 'Konserve', matara: 'Su Şişesi', bandaj: 'Bandaj', hap: 'Radyasyon Hapı', kit: 'Sağlık Kiti' };
  const PARCA = ['yay', 'boru', 'plaka', 'disli']; // silah parçaları: varillerden ve sandıklardan çıkar
  const SEVIYE_KAYNAK = ['odun', 'tas', 'metal']; // Ahşap, Taş, Metal yapı
  const BASLANGIC = { odun: 500, tas: 250, metal: 0, kukurt: 0, yay: 0, boru: 0, plaka: 0, disli: 0, konserve: 2, matara: 2, bandaj: 2, hap: 0, kit: 0 };
  // silah numarası -> ücret (0 = MK23 herkeste var)
  const SILAH_TARIF = { 1: { odun: 100, metal: 150, yay: 2, boru: 1 }, 2: { odun: 200, metal: 100, yay: 1, boru: 2 }, 3: { odun: 150, metal: 350, yay: 3, boru: 2, disli: 2 }, 4: { metal: 200, yay: 2, boru: 1, disli: 1 },
    5: { odun: 200, metal: 50, boru: 1 }, 6: { odun: 100, metal: 300, yay: 2, boru: 2, disli: 2 }, 7: { odun: 200, metal: 500, boru: 3, disli: 3, plaka: 4 }, 8: { metal: 500, boru: 3, disli: 3, plaka: 4, yay: 2 } };
  const FUZE = { metal: 100, kukurt: 150, boru: 1, yay: 1 }, FUZE_EN = 5; // Stinger füzesi
  const ROKET_TARIF = [{ metal: 50, kukurt: 100 }, { metal: 75, kukurt: 150 }, { metal: 150, kukurt: 250 }, { metal: 75, kukurt: 175 }, { metal: 75, kukurt: 150 }];
  const MADEN = [{ ad: 'Taş', kaynak: 'tas', n: 40 }, { ad: 'Metal', kaynak: 'metal', n: 25 }, { ad: 'Kükürt', kaynak: 'kukurt', n: 25 }];
  const C = { FUZE, FUZE_EN, PARCA, KAYNAK, SEVIYE_KAYNAK, BASLANGIC, SILAH_TARIF, ROKET_TARIF, MADEN };
  if (typeof module !== 'undefined') module.exports = C; else kok.CRAFT = C;
})(this);
