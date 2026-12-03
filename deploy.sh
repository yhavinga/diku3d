#!/usr/bin/env bash
# Deploy de viewer en de spelserver naar de server uit .env (zie .env.example).
# Gebruik: ./deploy.sh — vanuit de repo-root of waar dan ook.
# Volgorde: rooktest → nginx-config → rsync → revisienotitie → controles.
#
# Eenmalig ingericht, niet door dit script:
# - Cloudflare: A-record van het domein naar de server en CNAME www, beide
#   geproxied; SSL-modus "Full (strict)", Always Use HTTPS, minimaal TLS 1.2.
#   Daarnaast A-record play naar de server, DNS-only: ssh (poort 2222) kan
#   niet door de proxy, die alleen HTTP(S) doorgeeft.
# - Server: Cloudflare Origin CA-certificaat in /etc/ssl/certs/diku3d.com.origin.pem,
#   sleutel in /etc/ssl/private/diku3d.com.key (alleen root). Geen certbot:
#   alleen Cloudflare hoeft dit certificaat te vertrouwen.
# - Authenticated Origin Pulls: in de zone een eigen clientcertificaat
#   (Cloudflare presenteert het aan de server), op de server
#   /etc/nginx/snippets/cloudflare-origin-pull.conf met de CA die het
#   uitgaf. Zonder dat snippet keurt `nginx -t` de config af.
# - ssh naar DEPLOY_HOST zonder wachtwoord, met sudo zonder wachtwoord.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
# Waar het heen gaat staat niet in de repo, maar in het gitignorede .env.
[ -f "$ROOT/.env" ] || { echo "✗  $ROOT/.env ontbreekt; kopieer .env.example en vul het in" >&2; exit 1; }
# shellcheck source=/dev/null
. "$ROOT/.env"
: "${DEPLOY_HOST:?DEPLOY_HOST ontbreekt in .env}"
SERVER="$DEPLOY_HOST"
DOCMAP="${DEPLOY_DIR:-/srv/diku3d}"
SITE="${DEPLOY_SITE:-diku3d-com}"
DOMEIN="${DEPLOY_URL:-https://diku3d.com}"

# --- 0. Revisie bepalen; niet-gecommit werk mag mee, maar niet ongemerkt.
SHA="$(git -C "$ROOT" rev-parse --short HEAD)"
if [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
  echo "⚠︎  Werkboom bevat niet-gecommitte wijzigingen — die worden mee gedeployed." >&2
fi
echo "▸ Deploy $SHA → $SERVER:$DOCMAP"

# --- 1. Rooktest. Er is geen build; dit zijn de goedkope checks uit CLAUDE.md
# die een kapotte pagina tegenhouden (syntaxis, imports, alle 45 .are-bestanden).
echo "▸ Rooktest"
# Elk bestand apart: `node --check a.js b.js` controleert alleen a.js en geeft
# b.js als argument mee.
(cd "$ROOT" && for f in src/*.js src/rules/*.js src/sb/*.js server/*.mjs; do node --check "$f" || exit 1; done \
  && node tools/import-check.mjs >/dev/null \
  && node tools/parse-check.mjs >/dev/null \
  && node tools/csp-check.mjs >/dev/null)
[ -f "$ROOT/merc21/area/midgaard.are" ] || { echo "✗  merc21/ is niet uitgecheckt (git submodule update --init)" >&2; exit 1; }

# --- 2. nginx-config uit de repo; alleen herladen als hij veranderd is, en
# nooit zonder dat `nginx -t` hem goedkeurt (de andere sites draaien mee).
echo "▸ nginx"
# GoAccess leest de eigen log van de site uit (tools/deploy/stats.sh).
ssh "$SERVER" "command -v goaccess >/dev/null || sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq goaccess >/dev/null"
# Die log blijft bewaard, in een eigen map: de rotatie van nginx zelf gooit in
# /var/log/nginx alles weg wat ouder is dan 14 dagen.
ssh "$SERVER" "sudo install -d -m 755 /var/log/diku3d && sudo tee /etc/logrotate.d/diku3d >/dev/null" < "$ROOT/tools/deploy/logrotate-diku3d.conf"
ssh "$SERVER" "sudo logrotate -d /etc/logrotate.d/diku3d >/dev/null 2>&1 || { echo '✗  logrotate keurt /etc/logrotate.d/diku3d af' >&2; sudo logrotate -d /etc/logrotate.d/diku3d; exit 1; }"
ssh "$SERVER" "sudo tee /etc/nginx/sites-available/$SITE.new >/dev/null" < "$ROOT/tools/deploy/nginx-diku3d.conf"
ssh "$SERVER" "set -e
  cd /etc/nginx/sites-available
  if sudo cmp -s $SITE.new $SITE; then sudo rm $SITE.new; exit 0; fi
  [ -f $SITE ] && sudo cp $SITE $SITE.prev
  sudo mv $SITE.new $SITE
  sudo ln -sf ../sites-available/$SITE /etc/nginx/sites-enabled/$SITE
  sudo mkdir -p $DOCMAP
  if sudo nginx -t 2>/dev/null; then sudo systemctl reload nginx; echo '  config vernieuwd'
  else
    echo '✗  nginx -t keurt de nieuwe config af; vorige teruggezet' >&2
    if [ -f $SITE.prev ]; then sudo mv $SITE.prev $SITE; else sudo rm -f $SITE /etc/nginx/sites-enabled/$SITE; fi
    sudo nginx -t; exit 1
  fi"

# --- 3. Alleen wat de browser ophaalt, plus de licenties (Diku en Merc eisen
# dat de credits meegaan). -R houdt de paden relatief aan de repo; de map is
# van root, dus rsync draait via sudo. -t bewaart tijdstempels, zodat
# ongewijzigde bestanden met een 304 afgaan.
echo "▸ rsync"
(cd "$ROOT" && rsync -rlptR --delete --rsync-path="sudo rsync" \
  --exclude .DS_Store --exclude /server/node_modules --exclude /server/data \
  index.html src vendor assets merc21/area LICENSE server \
  merc21/doc/license.txt merc21/doc/license.doc \
  "$SERVER:$DOCMAP/")

# --- 4. Revisie vastleggen op de server (cat /srv/diku3d/REVISION);
# nginx geeft het bestand niet uit.
ssh "$SERVER" "sudo tee $DOCMAP/REVISION >/dev/null" <<EOF
$SHA $(date +%Y-%m-%dT%H:%M:%S)
EOF

# --- 4b. De spelserver (server/, systemd diku3d-server op 127.0.0.1:4000).
# Spelersbestanden, notes, bans en de wizlock staan in $DATA, buiten de
# gedeployde boom; bij de allereerste start staat de wizlock aan (alleen
# immortals), tot een implementor hem met `wizlock` uitzet. Of site.json
# bestaat vraagt sudo: de ssh-gebruiker kan niet in $DATA kijken (750,
# diku3d), dus een gewone test faalde altijd en elke deploy zette de wizlock
# weer aan en gooide de bans weg.
DATA="${DEPLOY_DATA:-/srv/diku3d-data}"
echo "▸ spelserver"
ssh "$SERVER" "sudo tee /etc/systemd/system/diku3d-server.service.new >/dev/null" < "$ROOT/tools/deploy/diku3d-server.service"
ssh "$SERVER" "set -e
  id diku3d >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /usr/sbin/nologin diku3d
  sudo install -d -o diku3d -g diku3d -m 750 $DATA
  sudo test -f $DATA/site.json || echo '{ \"version\": 1, \"wizlock\": true, \"bans\": [] }' | sudo -u diku3d tee $DATA/site.json >/dev/null
  # --ignore-scripts: geen installscript van een afhankelijkheid draait als root. ssh2 bouwt anders een
  # eigen crypto-binding en cpu-features; zonder vallen alle ciphers terug op node:crypto (poly1305 in wasm).
  cd $DOCMAP/server && sudo npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent
  cd /etc/systemd/system
  if ! sudo cmp -s diku3d-server.service.new diku3d-server.service; then
    sudo mv diku3d-server.service.new diku3d-server.service && sudo systemctl daemon-reload && echo '  unit vernieuwd'
  else sudo rm diku3d-server.service.new; fi
  sudo systemctl enable --quiet diku3d-server
  start=\$(date +%s.%N)
  sudo systemctl restart diku3d-server
  # De server laadt de wereld voor hij luistert; tot dan geeft nginx 502. Wacht tot poort 4000
  # antwoordt (hoogstens 60 s), zodat de controles hieronder niet in dat gat vallen.
  for i in \$(seq 60); do
    c=\$(curl -s -o /dev/null -w '%{http_code}' --max-time 1 http://127.0.0.1:4000/ws || true)
    [ \"\$c\" != 000 ] && break
    sleep 1
  done
  echo \"  server luistert na \$(awk -v a=\$start -v b=\$(date +%s.%N) 'BEGIN{printf \"%.1f\", b-a}') s (HTTP \$c)\"
  systemctl is-active --quiet diku3d-server || { sudo journalctl -u diku3d-server -n 30 --no-pager; exit 1; }"

# --- 4c. De terminal-ingang (server/ssh.mjs, systemd diku3d-ssh, openbaar op
# poort 2222). Hij speelt elke ssh-sessie als nog een client van de spelserver
# hierboven en legt de wereld zelf uit, dus hij herstart na de spelserver: zo
# draaien beide dezelfde code. De host-sleutel maakt hij bij de eerste start,
# in $DATA/ssh; een nieuwe sleutel laat de ssh van elke terugkerende speler
# weigeren, dus die staat buiten de gedeployde boom.
echo "▸ terminal-ingang"
ssh "$SERVER" "sudo tee /etc/systemd/system/diku3d-ssh.service.new >/dev/null" < "$ROOT/tools/deploy/diku3d-ssh.service"
ssh "$SERVER" "set -e
  sudo install -d -o diku3d -g diku3d -m 700 $DATA/ssh
  cd /etc/systemd/system
  if ! sudo cmp -s diku3d-ssh.service.new diku3d-ssh.service; then
    sudo mv diku3d-ssh.service.new diku3d-ssh.service && sudo systemctl daemon-reload && echo '  unit vernieuwd'
  else sudo rm diku3d-ssh.service.new; fi
  sudo systemctl enable --quiet diku3d-ssh
  sudo systemctl restart diku3d-ssh
  # Hij laadt de wereld voor hij luistert; wacht tot poort 2222 zich als ssh meldt (hoogstens 30 s).
  for i in \$(seq 30); do
    b=\$(timeout 2 bash -c 'exec 3<>/dev/tcp/127.0.0.1/2222; head -c 7 <&3' 2>/dev/null || true)
    [ \"\$b\" = SSH-2.0 ] && break
    sleep 1
  done
  [ \"\$b\" = SSH-2.0 ] || { sudo journalctl -u diku3d-ssh -n 30 --no-pager; echo '✗  poort 2222 meldt zich niet als ssh' >&2; exit 1; }
  echo '  ssh luistert op 2222'"

# --- 5. Van buitenaf, door Cloudflare: de pagina, de eerste module, een
# gebied en een model moeten er zijn, en het gebied moet als tekst komen.
echo "▸ Controle"
for pad in / /src/main.js /vendor/three/build/three.module.js /merc21/area/midgaard.are /assets/person_male.glb; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' "$DOMEIN$pad")"
  [ "$CODE" = "200" ] || { echo "✗  $DOMEIN$pad antwoordt met HTTP $CODE" >&2; exit 1; }
done
# De pagina en een model (een location met eigen add_header) moeten het beleid
# dragen dat nginx-diku3d.conf zet: nginx erft add_header niet in zo'n location.
for pad in / /assets/person_male.glb; do
  curl -sI "$DOMEIN$pad" | grep -qi '^content-security-policy:' || { echo "✗  $DOMEIN$pad komt zonder Content-Security-Policy" >&2; exit 1; }
done
TYPE="$(curl -sI "$DOMEIN/merc21/area/midgaard.are" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-type"{print $2}')"
case "$TYPE" in text/plain*) ;; *) echo "✗  .are komt als '$TYPE'" >&2; exit 1 ;; esac
# De WebSocket moet door Cloudflare en nginx tot de server komen (101), en
# de broncode van de server mag niet als website uitgeleverd worden.
WS="$(curl -s --http1.1 --max-time 5 -o /dev/null -w '%{http_code}' \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$DOMEIN/ws" || true)"
[ "$WS" = "101" ] || { echo "✗  $DOMEIN/ws geeft $WS in plaats van 101" >&2; exit 1; }
SRC="$(curl -s -o /dev/null -w '%{http_code}' "$DOMEIN/server/main.mjs")"
[ "$SRC" = "404" ] || { echo "✗  $DOMEIN/server/main.mjs geeft $SRC in plaats van 404" >&2; exit 1; }
# De terminal-ingang van buitenaf, langs Cloudflare heen (het DNS-only record).
SSH_HOST="${DEPLOY_SSH_HOST:-play.diku3d.com}"
# Fd 9, niet 3: op macOS houdt de resolver na het opzoeken van een hostnaam
# fd 3 bezet, en bash die er een socket overheen zet wordt door de kernel
# gedood (SIGKILL, lege banner). Met een IP-adres of fd 9 gebeurt dat niet.
BANNER="$(timeout 5 bash -c "exec 9<>/dev/tcp/$SSH_HOST/2222; head -c 7 <&9" 2>/dev/null || true)"
[ "$BANNER" = "SSH-2.0" ] || { echo "✗  $SSH_HOST:2222 meldt zich niet als ssh ('$BANNER')" >&2; exit 1; }

echo "✓ Online: $DOMEIN en ssh -p 2222 $SSH_HOST (revisie $SHA)"
