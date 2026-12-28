import { useEffect, useState } from "react";
import { Pressable, Share, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { MAX_NAME } from "../lib/sender";
import { knownNames, thanksText, usePeople } from "../lib/people";
import { setVisited } from "../lib/visits";
import { Button, Chip, Sheet, T, TextField, usePalette } from "./ui";

/** Asks for the friend's name: names used before are one tap away. */
export function NameSheet({ title, initial, onSave, onClose }: { title: string; initial: string; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  const names = knownNames(usePeople()).filter((n) => n !== initial);
  const save = (n: string) => { onSave(n); onClose(); };
  return (
    <Sheet title={title} onClose={onClose}>
      <TextField value={name} onChangeText={setName} maxLength={MAX_NAME} placeholder="Arkadaşının adı" accessibilityLabel="Öneren kişi" autoCapitalize="words" autoFocus
        returnKeyType="done" onSubmitEditing={() => name.trim() && save(name)} />
      {!!names.length && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{names.map((n) => <Chip key={n} label={n} onPress={() => save(n)} />)}</View>}
      <T size="label" tone="muted">Bu isim sadece telefonunda kalır, paylaştığın sayfalarda görünmez.</T>
      <Button label="Kaydet" size="lg" block disabled={!name.trim()} onPress={() => save(name)} />
      {!!initial && <Button label="İsmi kaldır" variant="ghost" onPress={() => save("")} />}
    </Sheet>
  );
}

/** One line saying who recommended something, or asking it. */
export function RecommenderLine({ name, ask, onPress }: { name: string; ask: string; onPress: () => void }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name ? `Öneren: ${name}` : ask} onPress={onPress} hitSlop={8}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 32 }}>
      <Feather name="user" size={14} color={name ? c.accent : c.textMuted} />
      <T tone={name ? "default" : "muted"} weight={name ? "medium" : "regular"}>{name ? `Öneren: ${name}` : ask}</T>
      {!!name && <Feather name="edit-2" size={12} color={c.textFaint} />}
    </Pressable>
  );
}

type Told = { place: string; name: string };
const listeners = new Set<(t: Told) => void>();
/** Offers to let the friend know. Nothing is sent from here: the phone's Share menu opens with the words in it. */
export function tellFriend(place: string, name: string) { for (const l of listeners) l({ place, name }); }

/** "Gittim" for a place or a trip stop, with the offer to tell whoever recommended it. */
export function useMarkVisited() {
  const { places } = usePeople();
  return (p: { id: string; name: string; itemId?: string }) => {
    if (p.itemId) setVisited(p.itemId, true, p.id); else setVisited(p.id, true);
    if (places[p.id]) tellFriend(p.name, places[p.id]!);
  };
}

/** Mounted once at the root, so the offer shows wherever "Gittim" was tapped. */
export function TellFriendHost() {
  const [told, setTold] = useState<Told | null>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    const l = (t: Told) => { setText(thanksText(t.place)); setTold(t); };
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (!told) return null;
  const close = () => setTold(null);
  return (
    <Sheet title={`${told.name} önermişti`} onClose={close}>
      <T tone="muted">Gittiğini haber vermek ister misin? Mesajı sen gönderirsin.</T>
      <TextField multiline value={text} onChangeText={setText} maxLength={500} accessibilityLabel="Arkadaşına mesaj" />
      <Button label="Mesajı paylaş" icon="send" size="lg" block disabled={!text.trim()}
        onPress={() => { close(); Share.share({ message: text.trim() }).catch(() => undefined); }} />
      <Button label="Şimdi değil" variant="ghost" onPress={close} />
    </Sheet>
  );
}
