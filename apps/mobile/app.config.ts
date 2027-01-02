import type { ExpoConfig } from "expo/config";

// CI sets GITHUB_RUN_NUMBER, so each Android build installs over the last one.
const build = Number(process.env.GITHUB_RUN_NUMBER ?? 1);

const config: ExpoConfig = {
  name: "TripOS",
  slug: "tripos",
  version: "0.1.0",
  scheme: "tripos",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  android: {
    package: "app.tripos.mobile",
    versionCode: build,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#171717" },
    // The app needs nothing from the phone beyond the network.
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"],
    // Share links (https://tripos.muhsinulusoy.dev/s/<token>) and shared map invites (/m/<token>) open in the app. The site's
    // /.well-known/assetlinks.json names this app's signing certificate, so Android opens them without asking.
    intentFilters: [{
      action: "VIEW",
      autoVerify: true,
      data: [{ scheme: "https", host: "tripos.muhsinulusoy.dev", pathPrefix: "/s/" }, { scheme: "https", host: "tripos.muhsinulusoy.dev", pathPrefix: "/m/" }],
      category: ["BROWSABLE", "DEFAULT"],
    }],
  },
  ios: { bundleIdentifier: "app.tripos.mobile", buildNumber: String(build) },
  web: { bundler: "metro", output: "single" },
  plugins: [
    "expo-router",
    "expo-font",
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 96, backgroundColor: "#F6F6F4", dark: { backgroundColor: "#0D0D0E" } }],
    // Only the system photo picker is used: no camera, no microphone, no gallery permission.
    ["expo-image-picker", { cameraPermission: false, microphonePermission: false, photosPermission: false }],
    // While the app is open: "Yakınımda" and "İki saatim var". In the background only for "Yakınından geçince", which is
    // off until the person turns it on: Android watches the saved places itself (modules/reminders), no location service.
    ["expo-location", { locationWhenInUsePermission: "TripOS, kayıtlı yerlerinden yakınında olanları göstermek için konumunu kullanır.",
      isAndroidBackgroundLocationEnabled: true, isIosBackgroundLocationEnabled: false, isAndroidForegroundServiceEnabled: false }],
    "./plugins/with-share-intent",
    "./plugins/with-local-cleartext",
    "./plugins/with-abi-splits",
    "./plugins/with-release-signing",
  ],
};

export default config;
