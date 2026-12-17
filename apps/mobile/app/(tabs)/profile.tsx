import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, ErrorNote, Field, LoadingState, Notice, Screen, Segmented, Sheet, T, TextField, usePalette } from "../../components/ui";
import { api } from "../../lib/api";
import { config } from "../../lib/config";
import { oauthProviders, providerName, signInWith, type OAuthProvider } from "../../lib/oauth";
import { hasPendingShare } from "../../lib/pending-share";
import { supabase, useSession } from "../../lib/supabase";

type Mode = "signin" | "signup" | "reset";
const copy = {
  signin: { title: "Sign in to TripOS", sub: "Pick up where you left off.", action: "Sign in" },
  signup: { title: "Create your account", sub: "Everything you save stays private to you.", action: "Create account" },
  reset: { title: "Reset your password", sub: "We’ll email you a link to choose a new one.", action: "Send reset link" },
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 10 }}><T size="title" weight="semibold">{title}</T>{children}</View>;
}

function Account({ email }: { email: string | undefined }) {
  const c = usePalette();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const remove = useMutation({
    mutationFn: () => api("/account", "DELETE"),
    onSuccess: async () => { setOpen(false); await supabase.auth.signOut({ scope: "local" }); qc.clear(); router.replace("/"); },
  });
  useEffect(() => { if (hasPendingShare()) router.replace("/incoming"); }, []);
  return (
    <Screen title="Settings">
      <Section title="Account">
        <Card>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
              <T size="title" weight="semibold" tone="accent">{email?.[0]?.toUpperCase() ?? "?"}</T>
            </View>
            <View style={{ flex: 1 }}><T weight="semibold">{email}</T><T size="label" tone="muted">Signed in with email</T></View>
          </View>
          <Button label="Sign out" icon="log-out" variant="secondary" onPress={() => { void supabase.auth.signOut().then(() => qc.clear()); }} />
        </Card>
      </Section>
      <Section title="Share from other apps">
        <Card>
          <T>In TikTok, Instagram, YouTube, Chrome or any app, tap Share and choose TripOS. The link goes straight to place finding.</T>
          <T size="label" tone="muted">Don’t see TripOS in the list? Tap “More” or “Edit” at the end of the Share menu and turn it on.</T>
        </Card>
      </Section>
      <Section title="Privacy">
        <Card>
          <T weight="semibold">Who can see your data</T>
          <T tone="muted">Your shares, places, collections and trips are visible only to you. To find places, the text of what you share is processed by Cloudflare Workers AI and place names are looked up on OpenStreetMap.</T>
        </Card>
        <Card>
          <T weight="semibold">Delete account</T>
          <T tone="muted">Permanently removes your account and everything you saved.</T>
          <Button label="Delete account" variant="secondary" onPress={() => setOpen(true)} />
        </Card>
      </Section>
      {open && (
        <Sheet title="Delete your account?" onClose={() => setOpen(false)}>
          <T tone="muted">Everything you saved in TripOS will be permanently deleted. Type DELETE to confirm.</T>
          <TextField value={typed} onChangeText={setTyped} accessibilityLabel="Type DELETE to confirm" autoCapitalize="characters" autoFocus />
          <Button label="Delete my account" variant="danger" size="lg" block disabled={typed !== "DELETE" || remove.isPending} onPress={() => remove.mutate()} />
          <ErrorNote error={remove.error} />
        </Sheet>
      )}
    </Screen>
  );
}

function Auth() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === "signup" ? "signup" : "signin");
  useEffect(() => { if (params.mode === "signup") setMode("signup"); }, [params.mode]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function submit() {
    setBusy(true);
    setMessage(null);
    const address = email.trim();
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: address, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: address, password, options: { emailRedirectTo: `${config.webUrl}/profile` } });
        if (error) throw error;
        if (!data.session) setMessage({ text: "Check your inbox to confirm your email address, then sign in here.", error: false });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: `${config.webUrl}/reset-password` });
        if (error) throw error;
        setMessage({ text: "If that address has an account, a reset link is on its way.", error: false });
      }
      setPassword("");
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Something went wrong. Please try again.", error: true });
    } finally {
      setBusy(false);
    }
  }
  async function continueWith(provider: OAuthProvider) {
    setBusy(true);
    setMessage(null);
    try {
      await signInWith(provider);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Something went wrong. Please try again.", error: true });
    } finally {
      setBusy(false);
    }
  }
  const go = (m: Mode) => { setMode(m); setMessage(null); };
  const ok = email.trim().includes("@") && (mode === "reset" || password.length >= (mode === "signup" ? 8 : 1));
  return (
    <Screen title={copy[mode].title}>
      <T tone="muted" style={{ marginTop: -8 }}>{copy[mode].sub}</T>
      {hasPendingShare() && <Notice icon="share-2">Sign in and TripOS will look for places in what you just shared.</Notice>}
      {mode !== "reset" && oauthProviders.length > 0 && (
        <View style={{ gap: 8 }}>
          {oauthProviders.map((p) => (
            <Button key={p} label={`Continue with ${providerName[p]}`} variant="secondary" size="lg" block disabled={busy} onPress={() => void continueWith(p)} />
          ))}
          <T size="label" tone="muted" style={{ textAlign: "center" }}>or use your email</T>
        </View>
      )}
      {mode !== "reset" && <Segmented value={mode} onChange={go} options={[["signin", "Sign in"], ["signup", "Create account"]]} />}
      <Field label="Email">
        <TextField placeholder="you@example.com" accessibilityLabel="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
      </Field>
      {mode !== "reset" && (
        <Field label="Password">
          <TextField placeholder={mode === "signup" ? "At least 8 characters" : ""} accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry
            autoComplete={mode === "signup" ? "new-password" : "current-password"} onSubmitEditing={() => ok && void submit()} />
        </Field>
      )}
      <Button label={busy ? "One moment…" : copy[mode].action} size="lg" block disabled={busy || !ok} onPress={() => void submit()} />
      {message && <T tone={message.error ? "negative" : "muted"} size="label">{message.text}</T>}
      {mode === "signin" && <T size="label" tone="muted" onPress={() => go("reset")}>Forgot your password?</T>}
      {mode === "reset" && <T size="label" tone="accent" onPress={() => go("signin")}>Back to sign in</T>}
    </Screen>
  );
}

export default function Profile() {
  const session = useSession();
  if (session === undefined) return <Screen title="Settings"><LoadingState /></Screen>;
  return session ? <Account email={session.user.email} /> : <Auth />;
}
