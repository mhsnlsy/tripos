// Puts TripOS in Android's Share menu for links and text, for a single video or picture (ACTION_SEND), and for
// several pictures at once (ACTION_SEND_MULTIPLE), such as a batch of screenshots from the gallery.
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
        data: [{ $: { "android:mimeType": "text/plain" } }, { $: { "android:mimeType": "video/*" } }, { $: { "android:mimeType": "image/*" } },
          // A Google Maps export: the ZIP, or one list out of it.
          ...["application/zip", "application/x-zip-compressed", "text/csv", "text/comma-separated-values", "application/json", "application/geo+json"].map((t) => ({ $: { "android:mimeType": t } }))],
      });
    const multi = main["intent-filter"].some((f) => f.action?.some((a) => a.$["android:name"] === "android.intent.action.SEND_MULTIPLE"));
    if (!multi)
      main["intent-filter"].push({
        $: { "android:label": "TripOS" },
        action: [{ $: { "android:name": "android.intent.action.SEND_MULTIPLE" } }],
        category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
        data: [{ $: { "android:mimeType": "image/*" } }],
      });
    return mod;
  });
};
