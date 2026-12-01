import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { PersonRow, type Person } from "@/components/PersonRow";
import { Empty, ErrorNote, Icon, T, useColors } from "@/components/ui";

type Tab = "suggested" | "sellers";

/** Who to follow: people your follows follow, popular sellers, and popular people. Follow right from the list. */
export default function People() {
  const c = useColors();
  const { me } = useMe();
  const [tab, setTab] = useState<Tab>("suggested");
  const list = useApi<{ users: Person[] }>(`/people/suggested?limit=40${tab === "sellers" ? "&sellersOnly=true" : ""}`, [tab]);
  const [err, setErr] = useState<any>(null);

  async function toggle(p: Person) {
    if (!me) return router.push("/login");
    const on = !p.followedByMe;
    const set = (v: boolean) => list.setData((d) => d && { users: d.users.map((u) => (u.id === p.id ? { ...u, followedByMe: v } : u)) });
    set(on);
    try {
      await api(`/users/${p.id}/follow`, { method: on ? "POST" : "DELETE" });
    } catch (e) {
      set(!on);
      setErr(e);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: c.line }}>
        {(["suggested", "sellers"] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={{ flex: 1, alignItems: "center", paddingTop: 12 }}>
            <T size={15} weight={tab === t ? "800" : "600"} color={tab === t ? c.ink : c.muted}>{t === "suggested" ? "Suggested" : "Sellers"}</T>
            <View style={{ height: 4, width: 64, borderRadius: 2, marginTop: 10, backgroundColor: tab === t ? c.brand : "transparent" }} />
          </Pressable>
        ))}
      </View>
      <FlatList
        data={list.data?.users ?? []}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PersonRow p={item} onToggle={toggle} />}
        ListHeaderComponent={
          <View>
            <Pressable onPress={() => router.push("/search")} style={{ flexDirection: "row", alignItems: "center", gap: 10, margin: 16, marginBottom: 6, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.line }}>
              <Icon name="search" size={18} color={c.muted} />
              <T size={15} color={c.muted}>Search people and shops</T>
            </Pressable>
            <ErrorNote error={err ?? list.error} />
          </View>
        }
        ListEmptyComponent={list.loading ? <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} /> : <View style={{ padding: 16 }}><Empty title="You're all caught up">You already follow everyone we'd suggest. Check back as more sellers join.</Empty></View>}
        contentContainerStyle={{ paddingBottom: 40 }}
      />
    </View>
  );
}
