import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi, useMe } from "@/lib/hooks";
import { PostCard, type Post } from "@/components/PostCard";
import { Avatar, ErrorNote, Loading, T, useColors } from "@/components/ui";

/** A post with what it replies to above it and its replies below, plus a reply bar at the bottom. */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const r = useApi<{ post: Post; parent: Post | null; replies: Post[] }>(`/posts/${id}`);
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) return void (first.current = false);
      r.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]),
  );

  if (r.loading && !r.data) return <Loading />;
  if (!r.data) return <View style={{ padding: 16 }}><ErrorNote error={r.error ?? { message: "This post was deleted." }} /></View>;
  const { post, parent, replies } = r.data;
  const drop = (pid: string) => (pid === post.id ? router.back() : r.setData((d) => d && { ...d, replies: d.replies.filter((x) => x.id !== pid) }));

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <FlatList
        data={replies}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={
          <View>
            {parent && <PostCard post={parent} />}
            <View style={{ borderBottomWidth: 1, borderBottomColor: c.line }}>
              <PostCard post={post} big onDeleted={drop} />
            </View>
          </View>
        }
        renderItem={({ item }) => <PostCard post={item} onDeleted={drop} />}
        contentContainerStyle={{ paddingBottom: 20 }}
      />
      <Pressable
        onPress={() => router.push(`/post/new?replyTo=${post.id}&handle=${post.author.handle}`)}
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(10, insets.bottom), borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.paper }}
      >
        <Avatar uri={me?.user.avatarUrl} name={me?.user.displayName} size={30} />
        <View style={{ flex: 1, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingVertical: 9 }}>
          <T size={15} color={c.muted}>Post your reply</T>
        </View>
      </Pressable>
    </View>
  );
}
