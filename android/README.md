# IKR Accounts — Android app (Google Play)

The Android app is a **Trusted Web Activity**: it opens the live portal full-screen in Chrome, with the IKR icon,
orange status bar and splash screen. Every change you deploy on Vercel shows up in the app immediately;
you only rebuild the app to change its icon, name or domain.

The app is built by GitHub Actions, so you don't need Android Studio.

## One-time setup

1. **Check the domain.** Open `android/gradle.properties` and set `twaHost` to the portal's production domain
   (without `https://`), e.g. `ikracc.vercel.app` or your custom domain. Commit the change.
   If you later move to a custom domain, change it here, bump `twaVersionCode`, and publish an update.
2. **Create the signing key (upload key).**
   - In GitHub: *Settings → Secrets and variables → Actions → New repository secret*:
     `ANDROID_KEYSTORE_PASSWORD` = a strong password (keep a copy in your password manager).
   - *Actions → Android app → Run workflow*, tick **create_keystore**, run.
   - Download the **new-upload-keystore** artifact (it is deleted after 1 day). Keep `upload.jks` safe and backed up:
     without it you cannot publish updates.
   - Add three more secrets: `ANDROID_KEYSTORE_BASE64` = the contents of `upload.jks.base64.txt`,
     `ANDROID_KEY_ALIAS` = `upload`, `ANDROID_KEY_PASSWORD` = the same password.
   - The run's summary shows the **upload key SHA-256 fingerprint**. Copy it.
3. **Build the release.** *Actions → Android app → Run workflow* (leave create_keystore unticked).
   Download the **ikr-accounts-android** artifact: `app-release.aab` (for Google Play) and `app-release.apk`
   (to install directly on a phone for testing).
4. **Google Play Console** (needs a Google Play developer account, one-time US$25):
   - *Create app* → name **IKR Accounts**, App, Free.
   - *Test and release → Production* (or *Internal testing* first) → *Create new release* → upload `app-release.aab`.
     Accept **Play App Signing** when asked.
   - Store listing: use `android/play-store-icon-512.png` as the app icon and
     `android/play-feature-graphic-1024x500.png` as the feature graphic; add 2+ phone screenshots of the portal.
   - Fill in the Data safety form (the app collects email addresses for login and financial records entered by users;
     data is encrypted in transit) and a privacy policy URL.
   - For an internal-only company app you can publish to **Internal testing** and add the partners' Google accounts,
     so it never appears publicly.
5. **Link the app to the site (removes the browser address bar).**
   - Play Console → *Test and release → App integrity → App signing*: copy the **App signing key certificate SHA-256**.
   - In Vercel → *Settings → Environment Variables*, add
     `ANDROID_CERT_SHA256` = `<Play app signing SHA-256>,<upload key SHA-256>` (comma-separated), then redeploy.
   - Check `https://<your-domain>/.well-known/assetlinks.json` shows both fingerprints.

## Publishing an update

Only needed if the icon, name, colours or domain change (portal features update by themselves).
Run the workflow with `version_code` one higher than the last upload (and a new `version_name`),
then upload the new `.aab` in the Play Console.

## Files

- `gradle.properties` — domain, package name (`com.ikration.accounts`, never change after first upload), version.
- `app/src/main/AndroidManifest.xml` — TWA settings (status bar colour, splash, portrait).
- `app/src/main/res/` — launcher icons and splash generated from `public/logo.svg`.
- `play-store-icon-512.png`, `play-feature-graphic-1024x500.png` — Play Store listing graphics.
