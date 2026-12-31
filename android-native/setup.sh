#!/usr/bin/env bash
# Runs inside the new Capacitor project (../build) after "cap add android".
set -euo pipefail
trap 'echo "::error::setup.sh line $LINENO failed: $BASH_COMMAND" | tr "\n" " "' ERR
SRC="$GITHUB_WORKSPACE/android-native"
MANIFEST=android/app/src/main/AndroidManifest.xml
for p in ACCESS_COARSE_LOCATION ACCESS_FINE_LOCATION ACCESS_BACKGROUND_LOCATION FOREGROUND_SERVICE FOREGROUND_SERVICE_LOCATION CAMERA POST_NOTIFICATIONS USE_BIOMETRIC BLUETOOTH BLUETOOTH_ADMIN BLUETOOTH_SCAN BLUETOOTH_CONNECT BLUETOOTH_ADVERTISE NFC RECORD_AUDIO MODIFY_AUDIO_SETTINGS READ_CONTACTS WRITE_CONTACTS VIBRATE; do
  sed -i "s|</manifest>|    <uses-permission android:name=\"android.permission.$p\" />\n</manifest>|" "$MANIFEST"
done
for f in camera location.gps nfc bluetooth_le microphone; do
  sed -i "s|</manifest>|    <uses-feature android:name=\"android.hardware.$f\" android:required=\"false\" />\n</manifest>|" "$MANIFEST"
done
if [[ "$GITHUB_REPOSITORY" == */Runattend-app ]]; then
  sed -i 's|</activity>|    <intent-filter android:autoVerify="true">\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="https" android:host="runattend-run.netlify.app" />\n            </intent-filter>\n        </activity>|' "$MANIFEST"
fi
mkdir -p android/app/src/main/java/com/runattend/ble
cp "$SRC/BleAdvertiserPlugin.java" android/app/src/main/java/com/runattend/ble/
MAIN=$(find android/app/src/main/java -name MainActivity.java)
sed -i 's|extends BridgeActivity {}|extends BridgeActivity {\n    @Override\n    public void onCreate(android.os.Bundle state) {\n        registerPlugin(com.runattend.ble.BleAdvertiserPlugin.class);\n        super.onCreate(state);\n    }\n}|' "$MAIN"
grep -q BleAdvertiserPlugin "$MAIN"
# push notifications switch on when this file is added later
if [ -f "$SRC/google-services.json" ]; then cp "$SRC/google-services.json" android/app/; fi
# app icon and splash screen from the RUNATTEND icon
mkdir -p assets
node -e 'require("sharp")(process.env.GITHUB_WORKSPACE+"/icons/icon-512.png").resize(1024,1024).png().toFile("assets/logo.png").catch(e=>{console.error(e);process.exit(1)})'
npx capacitor-assets generate --android --iconBackgroundColor '#081d36' --iconBackgroundColorDark '#081d36' --splashBackgroundColor '#081d36' --splashBackgroundColorDark '#081d36'
npx cap sync android
