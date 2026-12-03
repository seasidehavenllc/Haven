import { useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { ErrorNote, Icon, T, s, useColors } from "@/components/ui";

type Msg = { role: "ai" | "seller"; content: string };
export type ChatListing = { title: string; description: string; condition: string | null; brand: string | null; model: string | null };

/**
 * A short chat on Review listing: the AI asks the questions it had about the photos, the seller answers by
 * typing or with the keyboard's mic, and every answer is worked into the listing (`onListing`).
 */
export function ListingChat({ scanId, questions, listing, onListing }: { scanId: string; questions: string[]; listing: () => ChatListing; onListing: (l: ChatListing) => void }) {
  const c = useColors();
  const first = questions.length
    ? `A few quick questions so buyers know exactly what they're getting. ${questions[0]}`
    : "Tell me anything a buyer should know: what's included, sizes, flaws, whether it works. I'll add it to the listing.";
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "ai", content: first }]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);

  async function send() {
    const said = text.trim();
    if (!said || busy) return;
    const next: Msg[] = [...msgs, { role: "seller", content: said }];
    setMsgs(next);
    setText("");
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ reply: string; listing: ChatListing }>(`/seller/scans/${scanId}/chat`, { body: { messages: next.slice(-20), listing: listing() } });
      onListing(r.listing);
      setMsgs([...next, { role: "ai", content: r.reply }]);
    } catch (e) {
      setErr(e);
      setMsgs(msgs);
      setText(said);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[s.card, { borderColor: c.ai, backgroundColor: c.card, gap: 8 }]}>
      <T weight="700">Finish the listing with AI</T>
      {msgs.map((m, i) => (
        <View
          key={i}
          style={{
            alignSelf: m.role === "ai" ? "flex-start" : "flex-end",
            maxWidth: "88%",
            backgroundColor: m.role === "ai" ? c.line : c.brand,
            borderRadius: 14,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <T size={14} color={m.role === "ai" ? c.ink : "#fff"}>{m.content}</T>
        </View>
      ))}
      {busy && (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <ActivityIndicator size="small" />
          <T size={12} color={c.muted}>Updating your listing…</T>
        </View>
      )}
      <ErrorNote error={err} />
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Type, or tap the mic on your keyboard"
          placeholderTextColor={c.muted}
          multiline
          style={[s.input, { flex: 1, borderColor: c.line, color: c.ink, backgroundColor: c.paper, minHeight: 44, maxHeight: 120, paddingTop: 10 }]}
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || busy}
          accessibilityRole="button"
          accessibilityLabel="Send"
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.brand, alignItems: "center", justifyContent: "center", opacity: !text.trim() || busy ? 0.5 : 1 }}
        >
          <Icon name="arrow-up" size={20} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}
