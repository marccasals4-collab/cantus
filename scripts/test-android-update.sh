#!/usr/bin/env bash
# Intended only for a clean, offline CI emulator. Never use a distribution key for instrumentation.
set -euo pipefail
export PATH="$ANDROID_HOME/build-tools/36.0.0:$ANDROID_HOME/platform-tools:$PATH"
cd "$(dirname "$0")/../android"
pkg=cat.cantus.faristol
[[ "$(adb get-serialno)" == emulator-* ]] || { echo "Cal un emulador"; exit 1; }
if adb shell pm path "$pkg" | grep -q '^package:'; then echo "Cal un emulador net"; exit 1; fi
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
export TEMP_PASS="$(openssl rand -hex 24)"
keytool -genkeypair -alias prova -keystore "$dir/prova.p12" -storepass:env TEMP_PASS \
  -storetype PKCS12 -keyalg RSA -validity 2 -dname 'CN=Cantus CI'
sign_test() {
  apksigner sign --ks "$dir/prova.p12" --ks-pass env:TEMP_PASS --out "$dir/$2.apk" "$1"
  apksigner verify "$dir/$2.apk"
}
run_phase() {
  adb shell input keyevent KEYCODE_WAKEUP
  adb shell wm dismiss-keyguard
  adb shell am instrument -w -e phase "$1" "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tee "$dir/$1.log"
  grep -q '^OK (1 test)' "$dir/$1.log"
}
unsigned=app/build/outputs/apk/release/app-release-unsigned.apk
sign_test "$unsigned" initial
sign_test app/build/outputs/apk/androidTest/release/app-release-androidTest.apk test
adb install -t "$dir/initial.apk"
adb install -t "$dir/test.apk"
before_ok=1
run_phase before || before_ok=0
if [[ -n ${RUNNER_TEMP:-} ]]; then
  mkdir -p "$RUNNER_TEMP/screens"
  for screen in login keyboard book menu reader; do
    adb pull "/sdcard/Android/data/$pkg/files/check-$screen.png" "$RUNNER_TEMP/screens/" || true
  done
fi
[[ "$before_ok" == 1 ]] || exit 1
next=$((CANTUS_VERSION_CODE+1))
CANTUS_VERSION_CODE="$next" ./gradlew -PcantusTestRelease :app:assembleRelease
sign_test "$unsigned" update
keytool -genkeypair -alias altre -keystore "$dir/other.p12" -storepass:env TEMP_PASS \
  -storetype PKCS12 -keyalg RSA -validity 2 -dname 'CN=Cantus alternative test signer'
apksigner sign --ks "$dir/other.p12" --ks-pass env:TEMP_PASS --out "$dir/other.apk" "$unsigned"
adb push "$dir/update.apk" "/sdcard/Android/data/$pkg/files/trial.apk"
adb push "$dir/other.apk" "/sdcard/Android/data/$pkg/files/other.apk"
run_phase verify
adb install -r -t "$dir/update.apk"
adb shell dumpsys package "$pkg" > "$dir/package.log"
grep "versionCode=$next " "$dir/package.log"
run_phase after
