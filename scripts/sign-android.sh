#!/usr/bin/env bash
# Run only on a trusted machine. The two private files stay outside the source tree.
set -euo pipefail
umask 077
: "${ANDROID_HOME:?Falta ANDROID_HOME}" "${CANTUS_KEYSTORE:?Falta el fitxer PKCS12}" "${CANTUS_PASSWORD_FILE:?Falta el fitxer de contrasenya}"
export PATH="$ANDROID_HOME/build-tools/36.0.0:$PATH"
source_apk=${1:-android/app/build/outputs/apk/release/app-release-unsigned.apk}
dest=${2:-.}
fingerprint=49151786ad05abf1116f42685b2069bd421a011d0486cc9e8abc67f58b1abd3e
info=$(aapt dump badging "$source_apk")
[[ $info == "package: name='cat.cantus.faristol' "* && $info != *"application-debuggable"* ]] || { echo "Paquet incorrecte" >&2; exit 1; }
code=$(sed -n "1s/.*versionCode='\\([0-9]*\\)'.*/\\1/p" <<< "$info")
version=$(sed -n "1s/.*versionName='\\([0-9.]*\\)'.*/\\1/p" <<< "$info")
[[ $version =~ ^([1-9][0-9]{0,3})\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)$ ]]
[[ $code -eq $((BASH_REMATCH[1]*10000+BASH_REMATCH[2]*100+BASH_REMATCH[3])) ]]
[[ -z ${CANTUS_VERSION_CODE:-} || $code == "$CANTUS_VERSION_CODE" ]]
if unzip -Z1 "$source_apk" | grep -Ei '\.(musicxml|xml\.zip|mxl|pdf|zip|jks|keystore|p12|pfx|pem|key)$'; then
  echo "El paquet conté fitxers inesperats" >&2
  exit 1
fi
expected=$(keytool -exportcert -alias cantus -keystore "$CANTUS_KEYSTORE" -storepass:file "$CANTUS_PASSWORD_FILE" | sha256sum | cut -d' ' -f1)
[[ $expected == "$fingerprint" ]] || { echo "El certificat no correspon a Cantus" >&2; exit 1; }
mkdir -p "$dest"
work=$(mktemp -d "$dest/.sign-XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
file="Cantus-$version.apk"
zipalign -c -P 16 4 "$source_apk"
apksigner sign --ks "$CANTUS_KEYSTORE" --ks-type PKCS12 --ks-key-alias cantus \
  --ks-pass "file:$CANTUS_PASSWORD_FILE" --v4-signing-enabled false --out "$work/$file" "$source_apk"
report=$(apksigner verify --verbose --print-certs "$work/$file")
grep -Fx "Signer #1 certificate SHA-256 digest: $fingerprint" <<< "$report"
grep -Fx 'Number of signers: 1' <<< "$report"
zipalign -c -P 16 4 "$work/$file"
mv "$work/$file" "$dest/$file"
(cd "$dest" && sha256sum "$file" | tee "$file.sha256")
