// https://tripos.muhsinulusoy.dev/mac: the latest macOS app (DMG), built by CI from main.
const DMG = "https://mmeiojixawycljfipney.supabase.co/storage/v1/object/public/downloads/macos/TripOS.dmg?download=TripOS.dmg";

export const onRequestGet = () =>
  new Response(null, { status: 302, headers: { Location: DMG, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
