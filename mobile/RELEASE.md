# Release APK (signed with your own key)

The `ServicePro.apk` in this folder is signed with a **development key**. Phones accept it, but it cannot go on Google Play and every rebuild by someone else would be a different app identity. For the client handover use your own key:

1. Open PowerShell in this `mobile` folder and run `.\make-release-key.ps1`. It asks for the company name and a password and creates `servicepro-release.jks` and `keystore.properties` (both ignored by git).
2. **Back up both files** outside this computer (password manager / safe storage). Lose them and you can never update the app on phones that already have it.
3. Run `.\build-release.ps1`. The signed file is `mobile\release\ServicePro-release.apk`.
4. Give that file to the client (or upload it to Google Play as an app bundle: `gradlew bundleRelease`).
5. Raise `versionCode` and `versionName` in `android/app/build.gradle` before each later release; phones only accept a higher `versionCode`.

Never commit the key or its password, and do not send them by chat or email.
