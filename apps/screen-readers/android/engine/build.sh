#!/usr/bin/env bash
# Builds the speech engine with the tools of the Android SDK alone: build.sh <where to put the APK>
set -euo pipefail
cd "$(dirname "$0")"
out=$(realpath -m "$1")
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 | sort -V | tail -n 1)
platform=$(find "$ANDROID_HOME/platforms" -mindepth 1 -maxdepth 1 -name 'android-[0-9]*' | sort -V | tail -n 1)/android.jar
java=${JAVA_HOME_21_X64:-$JAVA_HOME}/bin
export JAVA_HOME=${JAVA_HOME_21_X64:-$JAVA_HOME}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
"$tools/aapt2" compile --dir res -o "$work/res.zip"
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o "$work/engine.apk" "$work/res.zip"
"$java/javac" --release 17 -classpath "$platform" -d "$work/classes" src/*.java
find "$work/classes" -name '*.class' -exec "$tools/d8" --lib "$platform" --min-api 33 --output "$work" {} +
(cd "$work" && "$java/jar" uf engine.apk classes.dex)
"$tools/zipalign" -f 4 "$work/engine.apk" "$work/aligned.apk"
# A key for this build alone: the app is installed on an emulator that is thrown away.
"$java/keytool" -genkeypair -keystore "$work/key.jks" -storepass raincoat -alias key -keyalg RSA \
  -validity 30 -dname CN=raincoat 2> /dev/null
mkdir -p "$(dirname "$out")"
"$tools/apksigner" sign --ks "$work/key.jks" --ks-pass pass:raincoat --out "$out" "$work/aligned.apk"
echo "$out"
