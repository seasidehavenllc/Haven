import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { PersonRow, type Person } from "@/components/PersonRow";
import { Empty, ErrorNote, Icon, T, useColors } from "@/components/ui";

type Kind = "sellers" | "followers" | "following";
const TABS: [Kind, string][] = [["sellers", "Sellers"], ["followers", "Followers"], ["following", "Following"]];

/**
 * Who follows someone and who they follow, plus a Sellers tab with just the shops among their followers.
 * Tap a person to open their profile, or follow them right here. The add-person button opens Who to follow.
 */
export default function Follows() {
  const params = useLocalSearchParams<{ handle: string; tab?: Kind }>();
  const c = useColors();
  const { me } = useMe();
  const [kind, setKind] = useState<Kind>(params.tab === "following" ? "following" : params.tab === "sellers" ? "sellers" : "followers");
  const [rows, setRows] = useState<Person[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<any>(null);

  const load = useCallback(
    async (offset: number, replace: boolean) => {
      setLoading(true);
      try {
        const path = kind === "following" ? "following" : "followers";
        const r = await api<{ users: Person[]; total: number; next: number | null }>(`/users/${params.handle}/${path}?offset=${offset}&limit=50${kind === "sellers" ? "&sellers=true" : ""}`);
        setRows((x) => (replace ? r.users : [...x, ...r.users]));
        setNext(r.next);
        setErr(null);
      } catch (e) {
        setErr(e);
      } finally {
        setLoading(false);
      }
    },
    [params.handle, kind],
  );
  useEffect(() => {
    setRows([]);
    load(0, true);
  }, [load]);

  async function toggle(p: Person) {
    if (!me) return router.push("/login");
    const on = !p.followedByMe;
    setRows((x) => x.map((r) => (r.id === p.id ? { ...r, followedByMe: on } : r)));
    try {
      await api(`/users/${p.id}/follow`, { method: on ? "POST" : "DELETE" });
    } catch (e) {
      setRows((x) => x.map((r) => (r.id === p.id ? { ...r, followedByMe: !on } : r)));
      setErr(e);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <Stack.Screen
        options={{
          title: `@${params.handle}`,
          headerRight: () => (
            <Pressable onPress={() => router.push("/people")} hitSlop={10} accessibilityLabel="Who to follow">
              <Icon name="person-add-outline" size={22} color={c.ink} />
            </Pressable>
          ),
        }}
      />
      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderColor: c.line }}>
        {TABS.map(([k, label]) => (
          <Pressable key={k} onPress={() => setKind(k)} accessibilityRole="tab" accessibilityState={{ selected: kind === k }} style={{ flex: 1, alignItems: "center", paddingTop: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              {kind === k && <Icon name={k === "sellers" ? "storefront-outline" : k === "followers" ? "people-outline" : "person-outline"} size={15} color={c.ink} />}
              <T size={15} weight={kind === k ? "800" : "600"} color={kind === k ? c.ink : c.muted}>{label}</T>
            </View>
            <View style={{ height: 4, alignSelf: "stretch", marginHorizontal: 14, borderRadius: 2, marginTop: 10, backgroundColor: kind === k ? c.brand : "transparent" }} />
          </Pressable>
        ))}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingBottom: 40, flexGrow: 1 }}
        onEndReached={() => next != null && next > 0 && !loading && load(next, false)}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={err ? <View style={{ padding: 16 }}><ErrorNote error={err} /></View> : undefined}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} />
          ) : (
            <View style={{ padding: 16, gap: 14 }}>
              <Empty title={kind === "sellers" ? "No sellers follow this account yet" : kind === "followers" ? "No followers yet" : "Not following anyone yet"}>
                {kind === "sellers" ? "Shops that follow this account show up here." : kind === "followers" ? "People who follow this account show up here." : "Accounts this person follows show up here."}
              </Empty>
              <Pressable onPress={() => router.push("/people")} style={{ alignSelf: "center", backgroundColor: c.ink, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 11 }}>
                <T size={15} weight="800" color={c.paper}>Find people to follow</T>
              </Pressable>
            </View>
          )
        }
        ListFooterComponent={loading && rows.length > 0 ? <ActivityIndicator color={c.brand} style={{ marginVertical: 16 }} /> : undefined}
        renderItem={({ item }) => <PersonRow p={item} onToggle={toggle} />}
      />
    </View>
  );
}
