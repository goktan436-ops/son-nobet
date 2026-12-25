#!/data/data/com.termux/files/usr/bin/bash
# Son Nöbet - Android telefonu oyun sunucusu yapar (Termux)
# Kullanım:  curl -fsSLO https://raw.githubusercontent.com/goktan436-ops/son-nobet/main/telefon.sh && bash telefon.sh
KLASOR="$HOME/son-nobet"; AYAR="$HOME/.son-nobet-ayar"; LOG="$HOME/.son-nobet-tunel.log"
hata() { echo "HATA: $1"; exit 1; }

if ! command -v node >/dev/null || ! command -v git >/dev/null || ! command -v cloudflared >/dev/null; then
  pkg update -y && pkg install -y nodejs git cloudflared curl || hata "programlar kurulamadı"
fi
if [ -d "$KLASOR/.git" ]; then git -C "$KLASOR" pull --ff-only || echo "(güncellenemedi, eski sürümle devam)"
else git clone https://github.com/goktan436-ops/son-nobet "$KLASOR" || hata "oyun indirilemedi"; fi
cd "$KLASOR" && npm install --omit=dev || hata "kurulum yarıda kaldı"

if [ ! -f "$AYAR" ]; then
  read -rp "Render adresin (örnek: https://oyunum.onrender.com): " RENDER </dev/tty
  read -rp "Yönetici şifresi (Render'daki ADMIN_SIFRE ile aynı): " SIFRE </dev/tty
  RENDER="${RENDER%/}"; [[ "$RENDER" == http* ]] || RENDER="https://$RENDER"
  [[ "$SIFRE" =~ ^[A-Za-z0-9]{6,40}$ ]] || hata "şifre en az 6 harf/rakam olmalı, boşluk ve işaret olmasın"
  printf 'RENDER=%q\nSIFRE=%q\n' "$RENDER" "$SIFRE" > "$AYAR"; chmod 600 "$AYAR"
fi
. "$AYAR"

command -v termux-wake-lock >/dev/null && termux-wake-lock
trap 'kill $OYUN $TUNEL 2>/dev/null; command -v termux-wake-unlock >/dev/null && termux-wake-unlock' EXIT
trap 'exit' INT TERM
PORT=3000 MAX_PLAYERS=100 ADMIN_SIFRE="$SIFRE" node server.js & OYUN=$!
: > "$LOG"
cloudflared tunnel --url http://localhost:3000 > "$LOG" 2>&1 & TUNEL=$!

ADRES=""
for i in $(seq 60); do
  ADRES=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1)
  [ -n "$ADRES" ] && break; sleep 1
done
[ -n "$ADRES" ] || { tail -5 "$LOG"; hata "internet tüneli açılamadı"; }
echo; echo "Sunucu açık: $ADRES"
echo "Kapatmak için: CTRL + C"; echo

ONCEKI=""
while kill -0 $OYUN 2>/dev/null && kill -0 $TUNEL 2>/dev/null; do
  KOD=$(curl -s -m 60 -o /dev/null -w '%{http_code}' -X POST "$RENDER/api/oyun-sunucu" -d "{\"sifre\":\"$SIFRE\",\"adres\":\"$ADRES\"}")
  if [ "$KOD" != "$ONCEKI" ]; then
    case "$KOD" in
      204) echo "Render bağlandı. Oyuncular Render adresinden girebilir." ;;
      403|429) echo "Render şifreyi kabul etmedi: Render'da ADMIN_SIFRE aynı mı? Değiştirmek için: rm $AYAR" ;;
      *) echo "Render'a ulaşılamadı (kod $KOD), tekrar denenecek" ;;
    esac
    ONCEKI="$KOD"
  fi
  sleep 60
done
hata "sunucu durdu, komutu yeniden çalıştır"
