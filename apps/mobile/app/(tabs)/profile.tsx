import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImportRow } from "../../components/import-row";
import { Button, Card, IconTile, List, Row, ErrorNote, Field, LoadingState, Notice, Screen, Segmented, Sheet, T, TextField, usePalette } from "../../components/ui";
import { api } from "../../lib/api";
import { config } from "../../lib/config";
import { forgetImport } from "../../lib/google-import";
import { oauthProviders, providerName, signInWith, type OAuthProvider } from "../../lib/oauth";
import { clearPeople } from "../../lib/people";
import { canRemind, useReminderSettings } from "../../lib/reminders";
import { hasPendingShare } from "../../lib/pending-share";
import { forgetMaps, pendingInvite } from "../../lib/shared-maps";
import { supabase, useSession } from "../../lib/supabase";

type Mode = "signin" | "signup" | "reset";
const copy = {
  signin: { title: "TripOS’a giriş yap", sub: "Kaldığın yerden devam et.", action: "Giriş yap" },
  signup: { title: "Hesabını oluştur", sub: "Kaydettiğin her şey sadece sana görünür.", action: "Hesap oluştur" },
  reset: { title: "Şifreni sıfırla", sub: "Yeni şifre seçmen için e-postana bir bağlantı göndeririz.", action: "Sıfırlama bağlantısı gönder" },
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 10 }}><T size="title" weight="semibold">{title}</T>{children}</View>;
}

function Account({ email }: { email: string | undefined }) {
  const c = usePalette();
  const qc = useQueryClient();
  const r = useReminderSettings();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const remove = useMutation({
    mutationFn: () => api("/account", "DELETE"),
    onSuccess: async () => { setOpen(false); clearPeople(); forgetImport(); forgetMaps(); await supabase.auth.signOut({ scope: "local" }); qc.clear(); router.replace("/"); },
  });
  useEffect(() => {
    // What was waiting for sign-in: an invite to a shared map, then something shared from another app.
    const invite = pendingInvite();
    if (invite) router.replace(`/m/${invite}`); else if (hasPendingShare()) router.replace("/incoming");
  }, []);
  return (
    <Screen title="Profil">
      <Section title="Hesap">
        <Card>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
              <T size="title" weight="semibold" tone="accent">{email?.[0]?.toUpperCase() ?? "?"}</T>
            </View>
            <View style={{ flex: 1 }}><T weight="semibold">{email}</T><T size="label" tone="muted">E-postayla giriş yapıldı</T></View>
          </View>
          <Button label="Çıkış yap" icon="log-out" variant="secondary" onPress={() => { forgetImport(); forgetMaps(); void supabase.auth.signOut().then(() => qc.clear()); }} />
        </Card>
      </Section>
      {canRemind && (
        <List>
          <Row title="Hatırlatmalar" last leading={<IconTile icon="bell" />} onPress={() => router.push("/reminders")}
            detail={[r.near && "Yakınından geçince", r.weekend && "Cuma önerisi"].filter(Boolean).join(", ") || "Kapalı"} />
        </List>
      )}
      <ImportRow />
      <Section title="Başka uygulamalardan paylaşma">
        <Card>
          <T>Herhangi bir uygulamada Paylaş’a dokun, TripOS’u seç.</T>
          <T size="label" tone="muted">Listede yoksa “Diğer”e bak.</T>
        </Card>
      </Section>
      <Section title="Gizlilik">
        <Card>
          <T weight="semibold">Verilerini kim görebilir</T>
          <T tone="muted">Paylaşımların, yerlerin ve koleksiyonların sadece sana görünür. Ortak haritaya eklediğin yerleri ve haritadaki adını, o haritadaki diğer kişi de görür. Yer bulmak için paylaştığın metin Cloudflare Workers AI ile işlenir, yer adları OpenStreetMap’te aranır. Konumun, gittiğin yerler ve öneren kişilerin adları telefonunda kalır.</T>
        </Card>
        <Card>
          <T weight="semibold">Hesabı sil</T>
          <T tone="muted">Hesabını ve kaydettiğin her şeyi kalıcı olarak siler.</T>
          <Button label="Hesabı sil" variant="secondary" onPress={() => setOpen(true)} />
        </Card>
      </Section>
      {open && (
        <Sheet title="Hesabın silinsin mi?" onClose={() => setOpen(false)}>
          <T tone="muted">TripOS’ta kaydettiğin her şey kalıcı olarak silinir. Ortak haritaya eklediğin yerler, haritadaki diğer kişide adın olmadan kalır. Onaylamak için SİL yaz.</T>
          <TextField value={typed} onChangeText={setTyped} accessibilityLabel="Onaylamak için SİL yaz" autoCapitalize="characters" autoFocus />
          <Button label="Hesabımı sil" variant="danger" size="lg" block disabled={!["SİL", "SIL"].includes(typed.trim().toLocaleUpperCase("tr")) || remove.isPending} onPress={() => remove.mutate()} />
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
        if (!data.session) setMessage({ text: "E-posta adresini onaylamak için gelen kutuna bak, sonra buradan giriş yap.", error: false });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: `${config.webUrl}/reset-password` });
        if (error) throw error;
        setMessage({ text: "Bu adresle bir hesap varsa sıfırlama bağlantısı yolda.", error: false });
      }
      setPassword("");
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Bir şeyler ters gitti. Lütfen yeniden dene.", error: true });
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
      setMessage({ text: err instanceof Error ? err.message : "Bir şeyler ters gitti. Lütfen yeniden dene.", error: true });
    } finally {
      setBusy(false);
    }
  }
  const go = (m: Mode) => { setMode(m); setMessage(null); };
  const ok = email.trim().includes("@") && (mode === "reset" || password.length >= (mode === "signup" ? 8 : 1));
  return (
    <Screen title={copy[mode].title}>
      <T tone="muted" style={{ marginTop: -8 }}>{copy[mode].sub}</T>
      {!!pendingInvite() && <Notice icon="map">Giriş yap, seni çağıran haritaya katıl.</Notice>}
      {hasPendingShare() && <Notice icon="share-2">Giriş yap, TripOS az önce paylaştığın içerikteki yerleri arasın.</Notice>}
      {mode !== "reset" && oauthProviders.length > 0 && (
        <View style={{ gap: 8 }}>
          {oauthProviders.map((p) => (
            <Button key={p} label={`${providerName[p]} ile devam et`} variant="secondary" size="lg" block disabled={busy} onPress={() => void continueWith(p)} />
          ))}
          <T size="label" tone="muted" style={{ textAlign: "center" }}>ya da e-postanla devam et</T>
        </View>
      )}
      {mode !== "reset" && <Segmented value={mode} onChange={go} options={[["signin", "Giriş yap"], ["signup", "Hesap oluştur"]]} />}
      <Field label="E-posta">
        <TextField placeholder="sen@ornek.com" accessibilityLabel="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
      </Field>
      {mode !== "reset" && (
        <Field label="Şifre">
          <TextField placeholder={mode === "signup" ? "En az 8 karakter" : ""} accessibilityLabel="Şifre" value={password} onChangeText={setPassword} secureTextEntry
            autoComplete={mode === "signup" ? "new-password" : "current-password"} onSubmitEditing={() => ok && void submit()} />
        </Field>
      )}
      <Button label={busy ? "Bir saniye…" : copy[mode].action} size="lg" block disabled={busy || !ok} onPress={() => void submit()} />
      {message && <T tone={message.error ? "negative" : "muted"} size="label">{message.text}</T>}
      {mode === "signin" && <T size="label" tone="muted" onPress={() => go("reset")}>Şifreni mi unuttun?</T>}
      {mode === "reset" && <T size="label" tone="accent" onPress={() => go("signin")}>Girişe dön</T>}
    </Screen>
  );
}

export default function Profile() {
  const session = useSession();
  if (session === undefined) return <Screen title="Profil"><LoadingState /></Screen>;
  return session ? <Account email={session.user.email} /> : <Auth />;
}
