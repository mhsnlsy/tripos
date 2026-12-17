// One APK per CPU type instead of one with every type inside: the phone gets arm64-v8a, the emulator x86_64.
// Keeps the phone's APK small enough for the download bucket's 50 MB limit.
const { withAppBuildGradle } = require("expo/config-plugins");

const BLOCK = `
    splits {
        abi {
            enable true
            reset()
            include "arm64-v8a", "x86_64"
            universalApk false
        }
    }
`;

module.exports = function withAbiSplits(config) {
  return withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes("splits {"))
      mod.modResults.contents = mod.modResults.contents.replace(/android\s*\{\n/, (m) => m + BLOCK);
    return mod;
  });
};
