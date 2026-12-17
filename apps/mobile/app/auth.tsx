import { Redirect } from "expo-router";

/** The sign-in browser tab returns to tripos://auth; the session is read in lib/oauth.ts, so just go to Settings. */
export default function AuthReturn() {
  return <Redirect href="/profile" />;
}
