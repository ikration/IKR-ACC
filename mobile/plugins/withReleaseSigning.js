/**
 * Signs the release build without EAS:
 * - with the Play upload key when ANDROID_KEYSTORE_PATH (+ _PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD) is set (GitHub secrets),
 * - otherwise with the committed test key (credentials/test-signing.keystore), so every sideloaded APK has the same
 *   signature and installs over the previous one (including the earlier web-wrapper app). Never upload a test-signed build to Play.
 * Also sets versionCode from the ANDROID_VERSION_CODE environment variable, so each CI build installs over the last.
 */
const { withAppBuildGradle } = require('expo/config-plugins');
const path = require('path');

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('ikrRelease')) return cfg;
    const testKs = path.resolve(cfg.modRequest.projectRoot, 'credentials/test-signing.keystore').replace(/\\/g, '/');
    const block = `
        ikrRelease {
            def ks = System.getenv('ANDROID_KEYSTORE_PATH')
            if (ks) {
                storeFile file(ks)
                storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
                keyAlias System.getenv('ANDROID_KEY_ALIAS')
                keyPassword System.getenv('ANDROID_KEY_PASSWORD')
            } else {
                storeFile file('${testKs}')
                storePassword 'ikrtest123'
                keyAlias 'ikrtest'
                keyPassword 'ikrtest123'
            }
        }`;
    g = g.replace(/signingConfigs\s*\{/, (m) => m + block);
    // the release build type: use the release key instead of the debug key
    g = g.replace(/(release\s*\{[^{}]*?)signingConfig\s+signingConfigs\.debug/, '$1signingConfig signingConfigs.ikrRelease');
    g = g.replace(/versionCode\s+\d+/, "versionCode Integer.parseInt(System.getenv('ANDROID_VERSION_CODE') ?: '200')");
    if (!g.includes('signingConfigs.ikrRelease')) throw new Error('withReleaseSigning: could not find the release build type in app/build.gradle');
    cfg.modResults.contents = g;
    return cfg;
  });
};
