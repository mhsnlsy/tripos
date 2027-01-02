import type { Metadata } from "next";
import { CONTACT_EMAIL, LegalPage } from "../../components/legal";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="January 2, 2027">
      <p>TripOS turns posts, links and videos you share into places you can keep for your trips. This page says what we keep, why, and how to remove it.</p>

      <h2>What we keep</h2>
      <ul>
        <li><strong>Your account:</strong> your email address, and if you sign in with Google, the name and profile picture Google shares with us. Passwords are stored only as a secure hash by our sign-in provider.</li>
        <li><strong>What you share with TripOS:</strong> the links and text you send, and the text the app reads from a shared video or screenshot.</li>
        <li><strong>What you save:</strong> places, collections, trips, the share links you turn on, and the shared maps you join with the name you chose for them.</li>
        <li><strong>Usage limits:</strong> how many seconds of video speech were turned into text each day, so we can apply the daily limit.</li>
      </ul>

      <h2>What we don&apos;t keep</h2>
      <ul>
        <li>Screenshots and video frames are read on your phone. The pictures are not uploaded.</li>
        <li><strong>Your location</strong> stays on your phone. The Android app uses it to show saved places near you and, only if you turn on &quot;Yakınından geçince&quot; (tell me when I&apos;m near a saved place), also when the app is closed or not in use. We don&apos;t receive it or keep a history of it. You can turn this off in Profile or in your phone&apos;s settings.</li>
        <li>The places you mark as visited and the names of friends who recommended a place are kept only on your phone.</li>
        <li>A shared video&apos;s sound is sent once to be turned into text. We keep the text, not the sound.</li>
        <li>We don&apos;t sell your data, show ads, or use tracking or advertising cookies.</li>
      </ul>

      <h2>Who processes it</h2>
      <ul>
        <li><strong>Supabase</strong> stores your account and everything you save.</li>
        <li><strong>Cloudflare</strong> hosts the website and API, and runs the AI models that find places in shared text and transcribe video speech.</li>
        <li><strong>OpenStreetMap (Nominatim) and Photon</strong> receive the place names we look up (for a Google Maps list you import, also roughly where to look), without your account details.</li>
        <li><strong>MET Norway</strong> provides the weather for the weekend suggestion. Our server asks for the forecast around one of your saved places, rounded to about 10 km, without your account details or your phone&apos;s address.</li>
        <li><strong>Google Play services</strong> on your phone watches the areas around your saved places if you turn on &quot;Yakınından geçince&quot;.</li>
        <li><strong>Google</strong> handles sign-in if you choose &quot;Continue with Google&quot;.</li>
      </ul>

      <h2>Sharing</h2>
      <p>Your places, collections and trips are private. If you turn on a share link, anyone with that link can view that one collection or trip until you turn the link off.</p>
      <p>A shared map is for two people. Each sees the places put on that map, who added them, the link of the post they came from, which were marked as visited, and the name the other chose. Nothing else in your library is shown. An invite link works once and expires after 14 days; until then, whoever has it can see the map&apos;s name and yours. If you leave a map or delete your account, the places you added stay on it for the other person, without your name.</p>

      <h2>Deleting your data</h2>
      <p>Go to Profile and choose Delete account. Your account and everything you saved are permanently deleted.</p>

      <h2>Contact</h2>
      <p>Questions about your data: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
    </LegalPage>
  );
}
