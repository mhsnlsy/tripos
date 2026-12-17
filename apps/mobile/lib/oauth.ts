import * as WebBrowser from "expo-web-browser";
import { config } from "./config";
import { supabase } from "./supabase";

export type OAuthProvider = "google" | "apple";
export const oauthProviders: OAuthProvider[] = config.oauthProviders;
export const providerName: Record<OAuthProvider, string> = { google: "Google", apple: "Apple" };

/** Where Supabase sends the browser back to. It must be in the project's allowed redirect URLs. */
export const OAUTH_REDIRECT = "tripos://auth";

/**
 * Opens the provider's sign-in page in an in-app browser tab and keeps the session it returns.
 * Resolves false when the person closes the tab. The tokens come back in the redirect's fragment
 * (implicit flow), so the email links handled by the website keep working unchanged.
 */
export async function signInWith(provider: OAuthProvider): Promise<boolean> {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: OAUTH_REDIRECT, skipBrowserRedirect: true } });
  if (error) throw error;
  const result = await WebBrowser.openAuthSessionAsync(data.url, OAUTH_REDIRECT);
  if (result.type !== "success") return false;
  const params = readRedirect(result.url);
  const problem = params.get("error_description") ?? params.get("error");
  if (problem) throw new Error(problem.replace(/\+/g, " "));
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (!access_token || !refresh_token) throw new Error("Sign-in didn’t finish. Please try again.");
  const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
  if (sessionError) throw sessionError;
  return true;
}

/** Reads both the query and the fragment of a redirect URL; the fragment wins. */
export function readRedirect(url: string): URLSearchParams {
  const [beforeHash, hash = ""] = url.split("#");
  const query = beforeHash!.split("?")[1] ?? "";
  const params = new URLSearchParams(query);
  new URLSearchParams(hash).forEach((value, key) => params.set(key, value));
  return params;
}
