#!/bin/bash
# Furkan Fuat Auto Cut - macOS Kurulum Betigi
# Premiere Pro KAPALI iken calistirin.
# Calistirma:  Terminal'de  ->  bash install.command
#              veya Finder'da cift tik (ilk sefer: sag tik > Ac).

set -e

BUNDLE_ID="com.furkanfuat.autocut"
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/$BUNDLE_ID"
SRC="$(cd "$(dirname "$0")" && pwd)"

echo ""
echo "============================================="
echo "  Furkan Fuat Auto Cut - Kurulum (macOS)"
echo "============================================="
echo ""

# --- Adim 1: CEP Developer Mode (PlayerDebugMode) ---
echo "[1/4] Adobe CEP Developer Mode aktif ediliyor..."
for v in 9 10 11 12 13; do
  defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 >/dev/null 2>&1 || true
  echo "      OK: CSXS.$v PlayerDebugMode = 1"
done
killall cfprefsd >/dev/null 2>&1 || true
echo ""

# --- Adim 2: Hedef klasor ---
echo "[2/4] CEP extensions klasoru hazirlaniyor..."
mkdir -p "$DEST"
echo "      Hedef: $DEST"
echo ""

# --- Adim 3: Dosyalari kopyala ---
echo "[3/4] Dosyalar kopyalaniyor..."
rsync -a --delete \
  --exclude '.git' \
  --exclude '*.ps1' \
  --exclude '*.command' \
  --exclude 'README.md' \
  "$SRC/" "$DEST/"
echo "      OK: Dosyalar kopyalandi"
echo ""

# --- Adim 4: ffmpeg izinleri + (gerekirse) npm install ---
echo "[4/4] ffmpeg hazirlaniyor..."

# Pakete gomulu binary'ler varsa calistirma izni ver ve karantinayi kaldir.
for f in "$DEST/bin/mac-arm64/ffmpeg" "$DEST/bin/mac-x64/ffmpeg" "$DEST/bin/ffmpeg"; do
  if [ -f "$f" ]; then chmod +x "$f" 2>/dev/null || true; fi
done
xattr -dr com.apple.quarantine "$DEST" >/dev/null 2>&1 || true

# Gomulu binary yoksa ve node varsa, ffmpeg-static'i indir.
if [ ! -f "$DEST/bin/mac-arm64/ffmpeg" ] && [ ! -f "$DEST/bin/mac-x64/ffmpeg" ] && \
   [ ! -f "$DEST/node_modules/ffmpeg-static/ffmpeg" ]; then
  if command -v npm >/dev/null 2>&1; then
    echo "      Gomulu ffmpeg yok; npm install ile indiriliyor..."
    ( cd "$DEST" && npm install --loglevel warn ) || \
      echo "      UYARI: npm install basarisiz. ffmpeg'i PATH'e ekleyin veya bin/ klasorune koyun."
  else
    echo "      UYARI: Gomulu ffmpeg yok ve Node.js bulunamadi."
    echo "      ffmpeg'i sisteme kurun (brew install ffmpeg) veya bin/mac-*/ffmpeg olarak koyun."
  fi
fi
echo ""

echo "============================================="
echo "Kurulum tamamlandi!"
echo "Premiere Pro'yu yeniden baslatin ve acin:"
echo "  Window > Extensions > Furkan Fuat Auto Cut"
echo "============================================="
echo ""
