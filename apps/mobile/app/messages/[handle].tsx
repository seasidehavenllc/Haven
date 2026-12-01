import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { Avatar, ErrorNote, Icon, Loading, T, useColors } from "@/components/ui";

type Msg = { id: string; body: string; createdAt: string; mine: boolean; readAt: string | null };
type Convo = { user: { id: string; handle: string; displayName: string; avatarUrl: string | null }; blocked: boolean; messages: Msg[] };

/** A one-to-one chat. Checks for new messages every few seconds while open. */
export default function Chat() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const c = useColors();
  const [convo, setConvo] = useState<Convo | null>(null);
  const [err, setErr] = useState<any>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const list = useRef<FlatList<Msg>>(null);

  const load = useCallback(async () => {
    try {
      setConvo(await api<Convo>(`/messages/${handle}`));
      setErr(null);
    } catch (e) {
      setErr(e);
    }
  }, [handle]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const m = await api<Msg>(`/messages/${handle}`, { method: "POST", body: { body } });
      setConvo((x) => (x ? { ...x, messages: [...x.messages, m] } : x));
      setText("");
      setErr(null);
    } catch (e) {
      setErr(e);
    } finally {
      setSending(false);
    }
  }

  const u = convo?.user;
  const msgs = convo?.messages ?? [];
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}>
      <Stack.Screen
        options={{
          headerTitle: () =>
            u ? (
              <Pressable onPress={() => router.push(`/u/${u.handle}`)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityRole="button" accessibilityLabel={`Open ${u.displayName}'s profile`}>
                <Avatar uri={u.avatarUrl} name={u.displayName} size={28} />
                <T size={16} weight="800" lines={1}>{u.displayName}</T>
              </Pressable>
            ) : null,
        }}
      />
      {!convo && !err ? (
        <Loading />
      ) : (
        <FlatList
          ref={list}
          data={msgs}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 6, flexGrow: 1, justifyContent: "flex-end" }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            u ? (
              <View style={{ alignItems: "center", gap: 8, paddingVertical: 40 }}>
                <Avatar uri={u.avatarUrl} name={u.displayName} size={72} />
                <T size={17} weight="800">{u.displayName}</T>
                <T size={13} color={c.muted}>@{u.handle}</T>
                <T size={13} color={c.muted}>Say hi to start the conversation.</T>
              </View>
            ) : undefined
          }
          renderItem={({ item: m, index }) => {
            const lastMine = m.mine && index === msgs.length - 1;
            return (
              <View style={{ alignItems: m.mine ? "flex-end" : "flex-start" }}>
                <View style={{ maxWidth: "80%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: m.mine ? c.brand : c.card, borderWidth: m.mine ? 0 : 1, borderColor: c.line }}>
                  <T size={15} color={m.mine ? "#fff" : c.ink}>{m.body}</T>
                </View>
                {lastMine && <T size={11} color={c.muted} style={{ marginTop: 2 }}>{m.readAt ? "Seen" : "Sent"}</T>}
              </View>
            );
          }}
        />
      )}
      <View style={{ paddingHorizontal: 16 }}>
        <ErrorNote error={err} />
      </View>
      {convo?.blocked ? (
        <T size={13} color={c.muted} style={{ padding: 16, textAlign: "center" }}>You can't message each other.</T>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 12, borderTopWidth: 1, borderColor: c.line }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message..."
            placeholderTextColor={c.muted}
            multiline
            maxLength={2000}
            style={{ flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, color: c.ink, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15 }}
          />
          <Pressable onPress={send} disabled={!text.trim() || sending} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: text.trim() ? c.brand : c.line, alignItems: "center", justifyContent: "center" }}>
            <Icon name="arrow-up" size={20} color="#fff" />
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
