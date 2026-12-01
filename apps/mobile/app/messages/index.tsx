import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useApi } from "@/lib/hooks";
import { Avatar, Empty, ErrorNote, Loading, T, useColors } from "@/components/ui";

type Row = { user: { id: string; handle: string; displayName: string; avatarUrl: string | null }; last: { body: string; createdAt: string; mine: boolean }; unread: number };

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

/** Everyone you've messaged with, newest first. */
export default function Inbox() {
  const c = useColors();
  const inbox = useApi<Row[]>("/messages");
  useFocusEffect(useCallback(() => void inbox.reload(), [inbox.reload]));

  if (inbox.loading && !inbox.data) return <Loading />;
  return (
    <FlatList
      style={{ backgroundColor: c.paper }}
      data={inbox.data ?? []}
      keyExtractor={(r) => r.user.id}
      contentContainerStyle={{ padding: 16, gap: 4 }}
      ListHeaderComponent={<ErrorNote error={inbox.error} />}
      ListEmptyComponent={<Empty title="No messages yet">Open someone's profile and tap Message.</Empty>}
      renderItem={({ item: r }) => (
        <Pressable onPress={() => router.push(`/messages/${r.user.handle}`)} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
          <Avatar uri={r.user.avatarUrl} name={r.user.displayName} size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={15} weight="800" lines={1}>{r.user.displayName}</T>
            <T size={13} color={r.unread ? c.ink : c.muted} weight={r.unread ? "700" : undefined} lines={1}>
              {r.last.mine ? "You: " : ""}{r.last.body} · {ago(r.last.createdAt)}
            </T>
          </View>
          {r.unread > 0 && (
            <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.live, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 }}>
              <T size={11} weight="800" color="#fff">{r.unread}</T>
            </View>
          )}
        </Pressable>
      )}
    />
  );
}
