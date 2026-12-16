import { useState } from "react";
import { Body, Button, Card, Heading, LoadingState, Screen, TextField } from "../../components/ui";
import { supabase, useSession } from "../../lib/supabase";

export default function Profile() {
  const session = useSession();
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setMessage(null);
    const credentials = { email: email.trim(), password };
    try {
      if (signup) {
        const { data, error } = await supabase.auth.signUp(credentials);
        if (error) throw error;
        if (!data.session) setMessage("Check your inbox to confirm your email address, then sign in.");
      } else {
        const { error } = await supabase.auth.signInWithPassword(credentials);
        if (error) throw error;
      }
      setPassword("");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (session === undefined) return <Screen title="Profile"><LoadingState /></Screen>;
  if (session)
    return (
      <Screen title="Profile">
        <Card>
          <Heading>Signed in</Heading>
          <Body muted>{session.user.email}</Body>
          <Button label="Sign out" onPress={() => void supabase.auth.signOut()} />
        </Card>
      </Screen>
    );
  return (
    <Screen title={signup ? "Create your account" : "Welcome back"}>
      <TextField placeholder="Email" accessibilityLabel="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <TextField placeholder="Password" accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={signup ? "new-password" : "current-password"} />
      <Button label={signup ? "Create account" : "Sign in"} onPress={() => void submit()} disabled={busy || !email.trim() || password.length < (signup ? 8 : 1)} />
      {message && <Body muted>{message}</Body>}
      <Body muted onPress={() => { setSignup(!signup); setMessage(null); }}>
        {signup ? "I already have an account" : "New here? Create an account"}
      </Body>
    </Screen>
  );
}
