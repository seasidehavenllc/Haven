import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { SellerBadge } from "./PostCard";
import { Avatar, T, useColors } from "./ui";

export type Person = { id: string; handle: string; displayName: string; avatarUrl: string | null; bio: string | null; isSeller: boolean; followedByMe: boolean; isMe: boolean; followedByMutuals?: number };

/** A person in a list: photo, name with the seller badge, @handle, bio, and a Follow / Following pill. */
export function PersonRow({ p, onToggle }: { p: Person; onToggle: (p: Person) => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.push(`/u/${p.handle}`)}
      accessibilityRole="button"
      accessibilityLabel={`Open ${p.displayName}'s profile`}
      style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? c.card : "transparent" })}
    >
      <Avatar uri={p.avatarUrl} name={p.displayName} size={46} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <T size={15} weight="800" lines={1} style={{ flexShrink: 1 }}>{p.displayName}</T>
              {p.isSeller && <SellerBadge size={13} />}
            </View>
            <T size={14} color={c.muted} lines={1}>@{p.handle}</T>
          </View>
          {!p.isMe && (
            <Pressable
              onPress={() => onToggle(p)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={p.followedByMe ? `Unfollow ${p.displayName}` : `Follow ${p.displayName}`}
              style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: p.followedByMe ? c.line : c.ink, backgroundColor: p.followedByMe ? "transparent" : c.ink, opacity: pressed ? 0.8 : 1 })}
            >
              <T size={14} weight="800" color={p.followedByMe ? c.ink : c.paper}>{p.followedByMe ? "Following" : "Follow"}</T>
            </Pressable>
          )}
        </View>
        {!!p.followedByMutuals && <T size={12} color={c.muted}>Followed by {p.followedByMutuals} {p.followedByMutuals === 1 ? "person" : "people"} you follow</T>}
        {!!p.bio && <T size={14} lines={2}>{p.bio}</T>}
      </View>
    </Pressable>
  );
}
