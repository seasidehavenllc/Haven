import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { report } from "@/lib/safety";
import { Avatar, Btn, ErrorNote, Icon, T, s, useColors } from "@/components/ui";

type Summary = { average: number | null; count: number; breakdown?: Record<string, number> };

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const c = useColors();
  const full = Math.round(value);
  return (
    <View style={{ flexDirection: "row", gap: 1 }} accessibilityLabel={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Icon key={n} name={n <= full ? "star" : "star-outline"} size={size} color={n <= full ? c.warn : c.muted} />)}
    </View>
  );
}

/**
 * Rating summary and reviews, loaded a page at a time. `path` is /products/:id/reviews or
 * /users/:handle/reviews. The seller can answer each review; anyone else can report one.
 */
export function ReviewSection({ path, sellerId, showProduct, empty }: { path: string; sellerId?: string; showProduct?: boolean; empty: string }) {
  const c = useColors();
  const { me } = useMe();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);

  async function load(page: number) {
    setBusy(true);
    try {
      const r = await api(`${path}?page=${page}`);
      setSummary(r.summary);
      setReviews((prev) => (page === 0 ? r.reviews : [...prev, ...r.reviews]));
      setNext(r.next?.page ?? null);
      setErr(null);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  if (!summary) return <ErrorNote error={err} />;
  return (
    <View style={{ gap: 10 }}>
      {summary.count ? (
        <View style={[s.card, { borderColor: c.line, backgroundColor: c.card, flexDirection: "row", alignItems: "center", gap: 16 }]}>
          <View style={{ alignItems: "center", gap: 2 }}>
            <T size={34} weight="800">{summary.average?.toFixed(1)}</T>
            <Stars value={summary.average ?? 0} size={12} />
            <T size={12} color={c.muted}>{summary.count} {summary.count === 1 ? "review" : "reviews"}</T>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            {[5, 4, 3, 2, 1].map((n) => {
              const k = summary.breakdown?.[n] ?? 0;
              return (
                <View key={n} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <T size={11} color={c.muted} style={{ width: 10 }}>{n}</T>
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.line, overflow: "hidden" }}>
                    <View style={{ width: `${(k / summary.count) * 100}%`, height: "100%", backgroundColor: c.warn }} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <T size={14} color={c.muted}>{empty}</T>
      )}
      {reviews.map((r) => (
        <ReviewCard key={r.id} r={r} showProduct={showProduct} canReply={!!sellerId && me?.seller?.id === sellerId} canReport={!!me && me.user.handle !== r.user.handle} onChange={(x) => setReviews((all) => all.map((y) => (y.id === x.id ? x : y)))} />
      ))}
      {next != null && reviews.length > 0 && <Btn kind="ghost" title="More reviews" busy={busy} onPress={() => load(next)} />}
    </View>
  );
}

function ReviewCard({ r, showProduct, canReply, canReport, onChange }: { r: any; showProduct?: boolean; canReply: boolean; canReport: boolean; onChange: (r: any) => void }) {
  const c = useColors();
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState(r.sellerReply ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  return (
    <View style={[s.card, { borderColor: c.line, backgroundColor: c.card, gap: 6 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable onPress={() => router.push(`/u/${r.user.handle}`)}>
          <Avatar uri={r.user.avatarUrl} name={r.user.displayName} size={28} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <T size={13} weight="700" lines={1}>{r.user.displayName}</T>
          <T size={11} color={c.muted}>Verified purchase · {new Date(r.createdAt).toLocaleDateString()}</T>
        </View>
        {canReport && (
          <Pressable hitSlop={10} accessibilityLabel="Report this review" onPress={() => report("review", r.id, "this review")}>
            <Icon name="ellipsis-horizontal" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      <Stars value={r.rating} />
      {showProduct && (
        <T size={12} color={c.brandLight} lines={1} onPress={() => router.push(`/p/${r.product.id}`)}>{r.product.title}</T>
      )}
      {!!r.body && <T size={14} style={{ lineHeight: 20 }}>{r.body}</T>}
      {r.sellerReply && !replying && (
        <View style={{ backgroundColor: c.line + "88", borderRadius: 12, padding: 10, gap: 2 }}>
          <T size={12} weight="700">Seller's answer</T>
          <T size={13}>{r.sellerReply}</T>
        </View>
      )}
      {canReply && !replying && (
        <T size={13} weight="700" color={c.brandLight} onPress={() => setReplying(true)}>{r.sellerReply ? "Edit your answer" : "Answer publicly"}</T>
      )}
      {replying && (
        <View style={{ gap: 8 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
            placeholder="Thank the buyer or explain what you'll do. Everyone can see this."
            placeholderTextColor={c.muted}
            style={[s.input, { borderColor: c.line, color: c.ink, minHeight: 80, paddingTop: 10, textAlignVertical: "top" }]}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn
              title={text.trim() ? "Post answer" : "Remove answer"}
              busy={busy}
              style={{ flex: 1 }}
              onPress={async () => {
                setBusy(true);
                setErr(null);
                try {
                  onChange(await api(`/seller/reviews/${r.id}/reply`, { body: { body: text } }));
                  setReplying(false);
                } catch (e) {
                  setErr(e);
                } finally {
                  setBusy(false);
                }
              }}
            />
            <Btn kind="ghost" title="Cancel" onPress={() => setReplying(false)} />
          </View>
          <ErrorNote error={err} />
        </View>
      )}
    </View>
  );
}

/** Under each item of a shipped order: rate it, or change or delete your rating. */
export function ReviewForm({ itemId, existing, onSaved }: { itemId: string; existing?: { id: string; rating: number; body: string } | null; onSaved: () => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      setOpen(false);
      onSaved();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return (
      <Pressable onPress={() => setOpen(true)} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityRole="button">
        {existing ? <Stars value={existing.rating} size={13} /> : <Icon name="star-outline" size={14} color={c.brandLight} />}
        <T size={13} weight="700" color={c.brandLight}>{existing ? "Edit review" : "Rate this item"}</T>
      </Pressable>
    );
  return (
    <View style={{ gap: 8, backgroundColor: c.line + "66", borderRadius: 12, padding: 10 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} hitSlop={4} onPress={() => setRating(n)} accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`}>
            <Icon name={rating >= n ? "star" : "star-outline"} size={30} color={rating >= n ? c.warn : c.muted} />
          </Pressable>
        ))}
      </View>
      <TextInput
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={1000}
        placeholder="How was the item and the seller? (optional)"
        placeholderTextColor={c.muted}
        style={[s.input, { borderColor: c.line, color: c.ink, minHeight: 70, paddingTop: 10, textAlignVertical: "top" }]}
      />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn title={existing ? "Save review" : "Post review"} disabled={!rating} busy={busy} style={{ flex: 1 }} onPress={() => run(() => api("/reviews", { body: { orderItemId: itemId, rating, body } }))} />
        <Btn kind="ghost" title="Cancel" onPress={() => setOpen(false)} />
      </View>
      {existing && (
        <T
          size={13}
          color={c.live}
          onPress={() =>
            Alert.alert("Delete your review?", undefined, [
              { text: "Cancel", style: "cancel" },
              { text: "Delete", style: "destructive", onPress: () => run(() => api(`/reviews/${existing.id}`, { method: "DELETE" })) },
            ])
          }
        >
          Delete review
        </T>
      )}
      <ErrorNote error={err} />
    </View>
  );
}
