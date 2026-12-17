// https://tripos.muhsinulusoy.dev/android: the latest Android app (APK), built by CI from main.
const APK = "https://mmeiojixawycljfipney.supabase.co/storage/v1/object/public/downloads/android/TripOS.apk?download=TripOS.apk";

export const onRequestGet = () =>
  new Response(null, { status: 302, headers: { Location: APK, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
