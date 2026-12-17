// Signs release builds with the app's own key when the build machine has unlocked it (TRIPOS_KEYSTORE and
// TRIPOS_KEY_PASSWORD, set by the Android workflow from the encrypted key in signing/). Without them the build
// keeps Expo's debug key, so a local build still works.
const { withAppBuildGradle } = require("expo/config-plugins");

const BLOCK = `
// TripOS release signing (plugins/with-release-signing.js)
if (System.getenv("TRIPOS_KEYSTORE")) {
    android.signingConfigs.create("tripos") {
        storeFile file(System.getenv("TRIPOS_KEYSTORE"))
        storeType "pkcs12"
        storePassword System.getenv("TRIPOS_KEY_PASSWORD")
        keyAlias "tripos"
        keyPassword System.getenv("TRIPOS_KEY_PASSWORD")
    }
    android.buildTypes.release.signingConfig android.signingConfigs.tripos
}
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes("TripOS release signing")) mod.modResults.contents += BLOCK;
    return mod;
  });
};
