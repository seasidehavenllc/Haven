import { Stack, router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMoney } from "@haven/shared";
import { api } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { choose } from "@/lib/safety";
import { Avatar, ErrorNote, Icon, T, useColors } from "@/components/ui";

const MAX = 500;
type Product = { id: string; title: string; media: { url: string }[]; variants: { priceCents: number }[] };
type Show = { id: string; title: string; status?: string; scheduledFor?: string | null };

/**
 * Write a post, or a reply when opened with ?replyTo=. Add a photo; sellers can also attach one of their
 * products or shows so people can shop straight from the post.
 */
export default function NewPost() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const params = useLocalSearchParams<{ replyTo?: string; handle?: string }>();
  const [body, setBody] = useState("");
  const [image, setImage] = useState<{ uri: string; url: string | null } | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [show, setShow] = useState<Show | null>(null);
  const [picking, setPicking] = useState<"product" | "show" | null>(null);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<any>(null);
  const reply = !!params.replyTo;
  const left = MAX - body.length;
  const ready = (body.trim().length > 0 || !!image?.url || !!product || !!show) && left >= 0 && !sending && !(image && !image.url);

  async function addPhoto() {
    const i = await choose("Add a photo", ["Take photo", "Choose from library"]);
    if (i < 0) return;
    const opts = { mediaTypes: ["images"] as ImagePicker.MediaType[], quality: 0.8 };
    let r: ImagePicker.ImagePickerResult;
    if (i === 0) {
      if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return setErr({ message: "Camera access is off. Turn it on in Settings." });
      r = await ImagePicker.launchCameraAsync(opts);
    } else {
      if (!(await ImagePicker.requestMediaLibraryPermissionsAsync()).granted) return setErr({ message: "Photo access is off. Turn it on in Settings." });
      r = await ImagePicker.launchImageLibraryAsync(opts);
    }
    if (r.canceled) return;
    const a = r.assets[0];
    setImage({ uri: a.uri, url: null });
    try {
      const fd = new FormData();
      fd.append("file", { uri: a.uri, name: a.fileName ?? "post.jpg", type: a.mimeType ?? "image/jpeg" } as any);
      const up = await api<{ url: string }>("/uploads", { form: fd });
      setImage({ uri: a.uri, url: up.url });
    } catch (e) {
      setImage(null);
      setErr(e);
    }
  }

  async function send() {
    setSending(true);
    setErr(null);
    try {
      await api("/posts", { body: { body: body.trim(), imageUrl: image?.url ?? null, productId: product?.id ?? null, streamId: show?.id ?? null, replyToId: params.replyTo ?? null } });
      router.back();
    } catch (e) {
      setErr(e);
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.paper }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ paddingTop: Platform.OS === "ios" ? 12 : insets.top + 8, paddingHorizontal: 16, paddingBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <T size={16}>Cancel</T>
        </Pressable>
        <Pressable onPress={send} disabled={!ready} accessibilityRole="button" style={{ backgroundColor: c.brand, opacity: ready ? 1 : 0.45, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8, minWidth: 70, alignItems: "center" }}>
          {sending ? <ActivityIndicator color="#fff" size="small" /> : <T size={15} weight="800" color="#fff">{reply ? "Reply" : "Post"}</T>}
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 6, gap: 12 }} keyboardShouldPersistTaps="handled">
        {reply && params.handle && (
          <T size={14} color={c.muted} style={{ marginLeft: 52 }}>
            Replying to <T size={14} color={c.brandLight}>@{params.handle}</T>
          </T>
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Avatar uri={me?.user.avatarUrl} name={me?.user.displayName} size={42} />
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={reply ? "Post your reply" : me?.canSell ? "What's dropping? New stock, deals, show times…" : "What's happening?"}
            placeholderTextColor={c.muted}
            multiline
            autoFocus
            maxLength={MAX + 50}
            style={{ flex: 1, color: c.ink, fontSize: 18, minHeight: 120, textAlignVertical: "top", paddingTop: 8 }}
          />
        </View>

        {image && (
          <View style={{ marginLeft: 52 }}>
            <Image source={{ uri: image.uri }} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 16, backgroundColor: c.card }} />
            {!image.url && <ActivityIndicator color="#fff" style={{ position: "absolute", top: "45%", alignSelf: "center" }} />}
            <Pressable onPress={() => setImage(null)} hitSlop={8} accessibilityLabel="Remove photo" style={{ position: "absolute", top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: "#000000bb", alignItems: "center", justifyContent: "center" }}>
              <Icon name="close" size={18} color="#fff" />
            </Pressable>
          </View>
        )}
        {product && <Attached icon="pricetag" title={product.title} sub={product.variants.length ? formatMoney(Math.min(...product.variants.map((v) => v.priceCents))) : ""} onRemove={() => setProduct(null)} />}
        {show && <Attached icon="radio" title={show.title} sub={show.status === "LIVE" ? "Live now" : show.scheduledFor ? new Date(show.scheduledFor).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Upcoming show"} onRemove={() => setShow(null)} tone={c.live} />}
        <ErrorNote error={err} />
      </ScrollView>

      {/* Toolbar above the keyboard. */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 22, paddingHorizontal: 18, paddingVertical: 10, paddingBottom: Math.max(10, insets.bottom), borderTopWidth: 1, borderTopColor: c.line }}>
        <Pressable onPress={addPhoto} hitSlop={8} accessibilityLabel="Add a photo">
          <Icon name="image-outline" size={24} color={c.brandLight} />
        </Pressable>
        {me?.canSell && !reply && (
          <>
            <Pressable onPress={() => setPicking("product")} hitSlop={8} accessibilityLabel="Attach a product">
              <Icon name="pricetag-outline" size={23} color={c.brandLight} />
            </Pressable>
            <Pressable onPress={() => setPicking("show")} hitSlop={8} accessibilityLabel="Attach a live show">
              <Icon name="radio-outline" size={24} color={c.brandLight} />
            </Pressable>
          </>
        )}
        <View style={{ flex: 1 }} />
        <T size={13} weight="700" color={left < 0 ? c.live : left < 40 ? c.warn : c.muted}>{left}</T>
      </View>

      {me && <Picker kind={picking} handle={me.user.handle} onClose={() => setPicking(null)} onProduct={setProduct} onShow={setShow} />}
    </KeyboardAvoidingView>
  );
}

function Attached({ icon, title, sub, onRemove, tone }: { icon: any; title: string; sub: string; onRemove: () => void; tone?: string }) {
  const c = useColors();
  return (
    <View style={{ marginLeft: 52, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, padding: 10 }}>
      <Icon name={icon} size={18} color={tone ?? c.brandLight} />
      <View style={{ flex: 1 }}>
        <T size={14} weight="700" lines={1}>{title}</T>
        {!!sub && <T size={12} color={c.muted}>{sub}</T>}
      </View>
      <Pressable onPress={onRemove} hitSlop={8} accessibilityLabel="Remove">
        <Icon name="close-circle" size={20} color={c.muted} />
      </Pressable>
    </View>
  );
}

/** Pick one of your products or shows to attach. */
function Picker({ kind, handle, onClose, onProduct, onShow }: { kind: "product" | "show" | null; handle: string; onClose: () => void; onProduct: (p: Product) => void; onShow: (s: Show) => void }) {
  const c = useColors();
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    if (!kind) return;
    setItems(null);
    if (kind === "product") api<any>(`/users/${handle}/products?limit=60`).then((r) => setItems(r.products)).catch(() => setItems([]));
    else
      api<any>(`/users/${handle}`)
        .then((p) => setItems([...(p.seller?.liveNow ? [{ ...p.seller.liveNow, status: "LIVE" }] : []), ...(p.seller?.upcoming ?? [])]))
        .catch(() => setItems([]));
  }, [kind, handle]);
  return (
    <Modal visible={!!kind} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.paper }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 }}>
          <T size={18} weight="800">{kind === "product" ? "Attach a product" : "Attach a show"}</T>
          <Pressable onPress={onClose} hitSlop={10}>
            <T size={16} color={c.brandLight}>Done</T>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}>
          {items == null ? (
            <ActivityIndicator color={c.brand} style={{ marginTop: 30 }} />
          ) : !items.length ? (
            <T color={c.muted} style={{ textAlign: "center", marginTop: 30 }}>{kind === "product" ? "List an item first, then attach it here." : "Schedule or start a show first, then attach it here."}</T>
          ) : (
            items.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => {
                  if (kind === "product") onProduct(x);
                  else onShow(x);
                  onClose();
                }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: pressed ? c.line : c.card })}
              >
                {kind === "product" ? (
                  <View style={{ width: 48, height: 48, borderRadius: 10, overflow: "hidden", backgroundColor: "#f4f7fa" }}>{x.media?.[0] && <Image source={{ uri: x.media[0].url }} style={{ width: 48, height: 48 }} />}</View>
                ) : (
                  <Icon name={x.status === "LIVE" ? "radio" : "calendar"} size={22} color={c.live} />
                )}
                <View style={{ flex: 1 }}>
                  <T size={15} weight="700" lines={1}>{x.title}</T>
                  <T size={12} color={c.muted}>
                    {kind === "product" ? (x.variants?.length ? formatMoney(Math.min(...x.variants.map((v: any) => v.priceCents))) : "") : x.status === "LIVE" ? "Live now" : x.scheduledFor ? new Date(x.scheduledFor).toLocaleString() : "Upcoming"}
                  </T>
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
