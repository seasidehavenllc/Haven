import { Stack, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Keyboard, Pressable, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { Avatar, Empty, ErrorNote, Icon, T, useColors } from "@/components/ui";

type Person = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  isSeller: boolean;
  shopName: string | null;
  followerCount: number;
  followedByMe: boolean;
  isMe: boolean;
};
type Scope = "all" | "sellers";

const count = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n));

/** Find people and sellers by name, @username or shop name. Results update as you type; tap one to open their profile. */
export default function SearchPeople() {
  const c = useColors();
  const { me } = useMe();
  const [text, setText] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [rows, setRows] = useState<Person[]>([]);
  const [searched, setSearched] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<any>(null);
  const seq = useRef(0);

  useEffect(() => {
    const q = text.trim();
    if (!q) {
      seq.current++;
      setRows([]);
      setSearched("");
      setLoading(false);
      return;
    }
    const n = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await api<{ users: Person[] }>(`/search/people?q=${encodeURIComponent(q)}&limit=30${scope === "sellers" ? "&sellersOnly=true" : ""}`);
        if (n !== seq.current) return;
        setRows(r.users);
        setSearched(q);
        setErr(null);
      } catch (e) {
        if (n === seq.current) setErr(e);
      } finally {
        if (n === seq.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [text, scope]);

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
      <Stack.Screen options={{ title: "Search people" }} />
      <View style={{ padding: 16, paddingBottom: 8, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 46, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}>
          <Icon name="search" size={18} color={c.muted} />
          <TextInput
            autoFocus
            placeholder="Names, @usernames or shops"
            placeholderTextColor={c.muted}
            value={text}
            onChangeText={setText}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
            clearButtonMode="while-editing"
            accessibilityLabel="Search people and sellers"
            style={{ flex: 1, color: c.ink, fontSize: 16, paddingVertical: 10 }}
          />
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {(["all", "sellers"] as const).map((k) => (
            <Pressable
              key={k}
              onPress={() => setScope(k)}
              accessibilityRole="tab"
              accessibilityState={{ selected: scope === k }}
              style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: scope === k ? c.brand : c.line, backgroundColor: scope === k ? c.brand : c.card }}
            >
              <T size={13} weight="700" color={scope === k ? "#fff" : c.ink}>{k === "all" ? "Everyone" : "Sellers"}</T>
            </Pressable>
          ))}
        </View>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(p) => p.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 4, flexGrow: 1 }}
        ListHeaderComponent={err ? <ErrorNote error={err} /> : undefined}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} />
          ) : searched ? (
            <Empty title="No one found">{`Nobody matches “${searched}”. Try a shorter name or their @username.`}</Empty>
          ) : (
            <Empty title={scope === "sellers" ? "Find a seller" : "Find people and sellers"}>Search by name, @username or shop name.</Empty>
          )
        }
        renderItem={({ item: p }) => (
          <Pressable
            onPress={() => router.push(`/u/${p.handle}`)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${p.displayName}'s profile`}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}
          >
            <Avatar uri={p.avatarUrl} name={p.displayName} size={48} />
            <View style={{ flex: 1, gap: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <T size={15} weight="700" lines={1} style={{ flexShrink: 1 }}>{p.displayName}</T>
                {p.isSeller && <Icon name="storefront" size={13} color={c.ai} />}
              </View>
              <T size={13} color={c.muted} lines={1}>
                @{p.handle} · {count(p.followerCount)} {p.followerCount === 1 ? "follower" : "followers"}
              </T>
              {p.isSeller && !!p.shopName && p.shopName !== p.displayName ? (
                <T size={12} color={c.muted} lines={1}>Shop: {p.shopName}</T>
              ) : !!p.bio ? (
                <T size={12} color={c.muted} lines={1}>{p.bio}</T>
              ) : null}
            </View>
            {!p.isMe && (
              <Pressable
                onPress={() => toggle(p)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={p.followedByMe ? `Unfollow ${p.displayName}` : `Follow ${p.displayName}`}
                style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: p.followedByMe ? c.line : c.brand, backgroundColor: p.followedByMe ? "transparent" : c.brand, opacity: pressed ? 0.8 : 1 })}
              >
                <T size={13} weight="700" color={p.followedByMe ? c.ink : "#fff"}>{p.followedByMe ? "Following" : "Follow"}</T>
              </Pressable>
            )}
          </Pressable>
        )}
      />
    </View>
  );
}
