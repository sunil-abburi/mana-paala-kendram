# ==============================================================================
# MANA PAALA KENDRAM (మన పాల కేంద్రం) - ALL APP COMMANDS (PowerShell)
# Project Folder: C:\APP_PROJECT\VERSION_1\mana-paala-kendram
# ==============================================================================


# ------------------------------------------------------------------------------
# 1. MAIN COMMANDS: START & STOP (TOP LIST)
# ------------------------------------------------------------------------------

# [START - Option A] Any Wi-Fi or Phone Mobile Hotspot (Auto-detects IP, no login needed)
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
$env:REACT_NATIVE_PACKAGER_HOSTNAME=(Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias 'Wi-Fi').IPAddress
npx expo start

# [START - Option B] Any Mobile Data / Remote Network (Run 'npx expo login' once first)
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx expo start --tunnel

# [START - Option C] Default Start
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npm start

# [START - Option D] Web Browser Preview on PC
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npm run web

# [STOP - Normal]
# Press Ctrl + C inside the running Expo terminal window.

# [STOP - Force Kill Port 8081 if stuck in background]
Get-NetTCPConnection -LocalPort 8081 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }


# ------------------------------------------------------------------------------
# 2. IN-TERMINAL KEYS (WHILE EXPO IS RUNNING)
# ------------------------------------------------------------------------------
# Press w        -> Open app in PC Web Browser
# Press r        -> Reload app on Android / iOS phones
# Press Ctrl + C -> Stop server


# ------------------------------------------------------------------------------
# 3. TESTS & VERIFICATION COMMANDS
# ------------------------------------------------------------------------------

# [TypeScript Check]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx tsc --noEmit

# [Run All 5 Core Unit Tests (9 PM Cut-off, 24h Lock, Bill Math, Voice AI)]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx tsc --ignoreConfig --strict --types node --outDir .test-dist --module commonjs --esModuleInterop --skipLibCheck --target es2022 tests/rules.test.ts
node --test .test-dist\tests\rules.test.js
Remove-Item -Recurse -Force .test-dist -ErrorAction SilentlyContinue

# [Verify Android & iOS Offline Bundle Export]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx expo export --platform android --output-dir .expo-verify-dist
npx expo export --platform ios --output-dir .expo-verify-ios
Remove-Item -Recurse -Force .expo-verify-dist, .expo-verify-ios -ErrorAction SilentlyContinue


# ------------------------------------------------------------------------------
# 4. MAINTENANCE & DEPENDENCIES
# ------------------------------------------------------------------------------

# [Check Project Health]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx expo-doctor

# [Install Any New Expo-Compatible Package]
# npx expo install <package-name>


# ------------------------------------------------------------------------------
# 5. BUILD SHAREABLE APK & APP STORE RELEASES (EAS)
# ------------------------------------------------------------------------------

# [One-Time EAS Setup] (No global install needed)
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx eas-cli@latest login
npx eas-cli@latest init

# [Push .env Supabase Keys to EAS Cloud Environments (Required before 1st build)]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx eas-cli@latest env:push preview --path=.env
npx eas-cli@latest env:push production --path=.env

# [Build Shareable Android APK for Field Testers (522408 & 522601)]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx eas-cli@latest build -p android --profile preview

# [Send 30-Second OTA Update to Existing Preview APK Testers (No APK Rebuild Needed)]
cd C:\APP_PROJECT\VERSION_1\mana-paala-kendram
npx eas-cli@latest update --branch preview --message "Update"

# [Production Store Builds]
npx eas-cli@latest build -p android --profile production
npx eas-cli@latest build -p ios --profile production
