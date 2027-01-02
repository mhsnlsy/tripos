import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, ErrorNote, ErrorState, Field, LoadingState, Screen, T, TextField, toast } from "../../components/ui";
import { useMyName } from "../../components/shared-map";
import { api } from "../../lib/api";
import { homeName } from "../../lib/features";
import { clearPendingInvite, getInvite, isInviteToken, openMap, savePendingInvite } from "../../lib/shared-maps";
import { useSession } from "../../lib/supabase";

/** Opens https://tripos.muhsinulusoy.dev/m/<token>: who is asking, and a button to join their map. */
export default function JoinMap() {
  const { token = "" } = useLocalSearchParams<{ token: string }>();
  const session = useSession();
  const qc = useQueryClient();
  const valid = isInviteToken(token);
  const q = useQuery({ queryKey: ["map-invite", token], queryFn: () => getInvite(token), enabled: valid, retry: 1 });
  const guess = useMyName();
  const [name, setName] = useState<string | null>(null);
  const mine = name ?? guess;
  const dead = !valid || q.data === null;
  useEffect(() => { if (dead) clearPendingInvite(); }, [dead]);
  const join = useMutation({
    mutationFn: () => api<{ id: string }>("/maps/join", "POST", { token, name: mine.trim() }),
    onSuccess: ({ id }) => {
      clearPendingInvite(); openMap(id);
      for (const k of ["maps", "map"]) void qc.invalidateQueries({ queryKey: [k] });
      toast("Haritaya katıldın"); router.replace("/");
    },
    // Used or cancelled while this page was open: ask again, so the page says so.
    onError: (e) => { if ((e as { status?: number }).status === 404) void q.refetch(); },
  });
  if (dead) return <Screen back={homeName}><EmptyState icon="link-2" title="Bu davet artık geçerli değil" body="Kullanılmış, iptal edilmiş ya da süresi dolmuş olabilir. Arkadaşından yeni bir link iste. Bu haritaya zaten katıldıysan ana ekranda duruyor."><Button label={session ? "Haritama git" : "Giriş yap"} onPress={() => router.replace(session ? "/" : "/profile")} /></EmptyState></Screen>;
  if (q.isPending || session === undefined) return <Screen back={homeName}><LoadingState /></Screen>;
  if (q.error || !q.data) return <Screen back={homeName}><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Screen>;
  return (
    <Screen back={homeName} title={`${q.data.from} seni “${q.data.title}” haritasına çağırdı`}>
      <T tone="muted">Birbirinize attığınız mekân videoları tek haritada toplanır. İkiniz de yer ekleyebilirsiniz.</T>
      {session ? (
        <>
          <Field label="Haritada görünecek adın"><TextField value={mine} onChangeText={setName} maxLength={40} placeholder="Adın" accessibilityLabel="Haritada görünecek adın" autoCapitalize="words" /></Field>
          <Button label="Haritaya katıl" icon="user-plus" size="lg" block busy={join.isPending} disabled={!mine.trim() || join.isPending} onPress={() => join.mutate()} />
          <ErrorNote error={join.error} />
        </>
      ) : (
        <Button label="Katılmak için giriş yap" size="lg" block onPress={() => { savePendingInvite(token); router.push("/profile"); }} />
      )}
      <T size="label" tone="muted">{`${q.data.from} yalnızca bu haritaya eklediğin yerleri görür. Öbür yerlerin sana özel kalır.`}</T>
    </Screen>
  );
}
