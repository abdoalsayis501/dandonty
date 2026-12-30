#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
SDK_DIR="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK_DIR/build-tools/35.0.0"
PLATFORM_JAR="$SDK_DIR/platforms/android-35/android.jar"
KEYSTORE_DIR="$HOME/.dandonty-keystore"
KEYSTORE="$KEYSTORE_DIR/dandonty-release.jks"
KEY_ALIAS="dandonty"
KEY_PASS_FILE="$KEYSTORE_DIR/pass.txt"
OUT_APK="$ROOT_DIR/dandonty.apk"

echo "[1/7] Building offline web bundle..."
(cd "$ROOT_DIR" && bun run build)

echo "[2/7] Staging exact web bundle into assets/www..."
rm -rf "$BUILD_DIR" "$ANDROID_DIR/assets/www"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/obj" "$BUILD_DIR/dex" "$BUILD_DIR/res_compiled" "$ANDROID_DIR/assets/www"
cp -r "$ROOT_DIR/dist/"* "$ANDROID_DIR/assets/www/"
rm -f "$ANDROID_DIR/assets/www/.nojekyll"

echo "[3/7] Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/res_compiled/res.zip"

echo "[4/7] Linking resources & assets into base APK..."
"$BUILD_TOOLS/aapt2" link \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$ANDROID_DIR/assets" \
  -0 mp4 -0 m4a -0 mp3 -0 webm \
  --java "$BUILD_DIR/gen" \
  -o "$BUILD_DIR/base.apk" \
  "$BUILD_DIR/res_compiled/res.zip" \
  --auto-add-overlay

echo "[5/7] Compiling Java sources..."
mapfile -t GEN_JAVA < <(find "$BUILD_DIR/gen" -name '*.java' | sort)
javac -encoding UTF-8 --release 11 \
  -cp "$PLATFORM_JAR" \
  -d "$BUILD_DIR/obj" \
  "${GEN_JAVA[@]}" \
  "$ANDROID_DIR/src/com/dandonty/surprise/MainActivity.java"

echo "[6/7] Converting bytecode to DEX with d8..."
find "$BUILD_DIR/obj" -name '*.class' > "$BUILD_DIR/classes.txt"
"$BUILD_TOOLS/d8" --lib "$PLATFORM_JAR" --min-api 24 --output "$BUILD_DIR/dex" @"$BUILD_DIR/classes.txt"

cp "$BUILD_DIR/base.apk" "$BUILD_DIR/unsigned.apk"
(cd "$BUILD_DIR/dex" && zip -q "$BUILD_DIR/unsigned.apk" classes.dex)

echo "[7/7] Aligning & signing release APK..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"
"$BUILD_TOOLS/zipalign" -c -v 4 "$BUILD_DIR/aligned.apk" | grep -E "resources\.arsc|background-music\.m4a|special-memory\.mp4|voice-note\.m4a|Verification"

mkdir -p "$KEYSTORE_DIR"
chmod 700 "$KEYSTORE_DIR"
if [[ ! -f "$KEYSTORE" ]]; then
  PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  printf '%s' "$PASS" > "$KEY_PASS_FILE"
  chmod 600 "$KEY_PASS_FILE"
  keytool -genkeypair -noprompt \
    -keystore "$KEYSTORE" \
    -storetype PKCS12 \
    -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10950 \
    -storepass "$PASS" -keypass "$PASS" \
    -dname "CN=Dandonty, O=Personal, C=EG"
fi

PASS="$(cat "$KEY_PASS_FILE")"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$PASS" \
  --key-pass "pass:$PASS" \
  --min-sdk-version 21 \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

echo "[verify] Checking signed APK alignment, signatures (v1+v2+v3), and badging..."
"$BUILD_TOOLS/zipalign" -c 4 "$OUT_APK"
"$BUILD_TOOLS/apksigner" verify --min-sdk-version 21 --verbose --print-certs "$OUT_APK"
"$BUILD_TOOLS/aapt2" dump badging "$OUT_APK" | awk 'NR<=15'

echo "Built signed APK: $OUT_APK"
ls -lh "$OUT_APK"
sha256sum "$OUT_APK"
