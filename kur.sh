#!/bin/bash
# Son Nöbet - Ubuntu sunucuya (Oracle Cloud ücretsiz) tek komutla kurulum
# Kullanım:  curl -fsSL https://raw.githubusercontent.com/goktan436-ops/son-nobet/main/kur.sh | sudo bash
set -e
[ "$(id -u)" = 0 ] || { echo "Başına sudo yazarak çalıştır"; exit 1; }
export DEBIAN_FRONTEND=noninteractive HOME=/root
apt-get update -y
apt-get install -y nodejs npm git caddy curl

id oyun >/dev/null 2>&1 || useradd --system --home /opt/son-nobet oyun
[ -d /opt/son-nobet/.git ] || git clone https://github.com/goktan436-ops/son-nobet /opt/son-nobet
git config --global --add safe.directory /opt/son-nobet
cd /opt/son-nobet && git pull --ff-only && npm install --omit=dev
mkdir -p /var/lib/son-nobet && chown oyun /var/lib/son-nobet

# yönetici şifresi ilk kurulumda üretilir
if [ ! -f /etc/son-nobet.env ]; then
  printf 'PORT=3000\nMAX_PLAYERS=100\nYAPI_DOSYA=/var/lib/son-nobet/yapi.json\nADMIN_SIFRE=%s\n' "${ADMIN_SIFRE:-$(tr -dc a-z0-9 </dev/urandom | head -c 10)}" > /etc/son-nobet.env
  chmod 600 /etc/son-nobet.env
fi

cat > /etc/systemd/system/son-nobet.service <<'S'
[Unit]
Description=Son Nobet oyun sunucusu
After=network.target
[Service]
User=oyun
WorkingDirectory=/opt/son-nobet
EnvironmentFile=/etc/son-nobet.env
ExecStart=/usr/bin/node server.js
Restart=always
[Install]
WantedBy=multi-user.target
S

# GitHub'da yeni sürüm varsa 5 dakika içinde kendini günceller
cat > /usr/local/bin/son-nobet-guncelle <<'S'
#!/bin/bash
cd /opt/son-nobet || exit 1
git fetch -q origin main || exit 0
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && exit 0
git reset -q --hard origin/main && npm install --omit=dev && systemctl restart son-nobet
S
chmod +x /usr/local/bin/son-nobet-guncelle
echo '*/5 * * * * root HOME=/root /usr/local/bin/son-nobet-guncelle >/dev/null 2>&1' > /etc/cron.d/son-nobet

# https adresi
IP=$(curl -fsS https://api.ipify.org)
ALAN="${ALAN:-$(echo "$IP" | tr . -).sslip.io}"
printf '%s {\n  reverse_proxy 127.0.0.1:3000\n}\n' "$ALAN" > /etc/caddy/Caddyfile

# Oracle'ın Ubuntu'su 80/443'ü kapalı getirir
for P in 80 443; do iptables -C INPUT -p tcp --dport $P -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport $P -j ACCEPT; done
command -v netfilter-persistent >/dev/null && netfilter-persistent save

systemctl daemon-reload
systemctl enable son-nobet caddy
systemctl restart son-nobet caddy

echo
echo "================ KURULDU ================"
echo "Oyun sunucusu:    https://$ALAN"
echo "Yönetici komutu:  /admin $(grep ADMIN_SIFRE /etc/son-nobet.env | cut -d= -f2)"
echo "Render'a ekle:    OYUN_SUNUCU = https://$ALAN"
