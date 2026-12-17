// Puts TripOS in Android's Share menu for links and text, and for a single video or picture (ACTION_SEND).
// What was shared reaches JavaScript through the local share-intent module.
const { withAndroidManifest } = require("expo/config-plugins");

module.exports = function withShareIntent(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    const main = app?.activity?.find((a) => a.$["android:name"] === ".MainActivity");
    if (!main) throw new Error("with-share-intent: MainActivity not found");
    main.$["android:launchMode"] = "singleTask";
    main["intent-filter"] = main["intent-filter"] ?? [];
    const has = main["intent-filter"].some((f) => f.action?.some((a) => a.$["android:name"] === "android.intent.action.SEND"));
    if (!has)
      main["intent-filter"].push({
        $: { "android:label": "TripOS" },
        action: [{ $: { "android:name": "android.intent.action.SEND" } }],
        category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
        data: [{ $: { "android:mimeType": "text/plain" } }, { $: { "android:mimeType": "video/*" } }, { $: { "android:mimeType": "image/*" } }],
      });
    return mod;
  });
};
