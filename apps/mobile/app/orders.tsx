import { router } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { useApi } from "@/lib/hooks";
import { ReviewForm } from "@/components/Reviews";
import { Chip, Empty, ErrorNote, Loading, Money, T, s, useColors } from "@/components/ui";

/** Things you bought, with tracking and reviews. Opened from the dashboard's My orders tile. */
export default function Orders() {
  const c = useColors();
  const orders = useApi<any[]>("/orders");
  return (
    <ScrollView contentContainerStyle={s.screen} refreshControl={<RefreshControl refreshing={orders.loading && !!orders.data} onRefresh={orders.reload} />}>
      {orders.loading && !orders.data ? <Loading /> : orders.error ? <ErrorNote error={orders.error} /> : !orders.data?.length ? <Empty title="No orders yet">Things you buy show up here with tracking.</Empty> : orders.data.map((o) => (
        <View key={o.id} style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <T weight="600">{o.seller.businessName}</T>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {o.isTest && <Chip label="Test" color={c.warn} />}
              <Chip label={o.status.replace(/_/g, " ").toLowerCase()} color={c.line} text={c.ink} />
            </View>
          </View>
          {o.items.map((i: any) => (
            <View key={i.id} style={{ gap: 6 }}>
              <T size={13} color={c.muted} onPress={i.variant?.productId ? () => router.push(`/p/${i.variant.productId}`) : undefined}>{i.quantity} × {i.titleSnapshot}</T>
              {["SHIPPED", "DELIVERED"].includes(o.status) && !i.review?.hidden && <ReviewForm itemId={i.id} existing={i.review} onSaved={orders.reload} />}
            </View>
          ))}
          {o.shipments?.map((sh: any) => (
            <View key={sh.id} style={{ gap: 2 }}>
              <T size={12} weight="600">{sh.status.replace(/_/g, " ").toLowerCase()}{sh.carrier ? ` · ${sh.carrier}` : ""}{sh.trackingNumber ? ` ${sh.trackingNumber}` : ""}</T>
              {sh.events?.[0] && <T size={12} color={c.muted}>{new Date(sh.events[0].occurredAt).toLocaleDateString()} · {sh.events[0].description ?? sh.events[0].status.toLowerCase()}{sh.events[0].location ? ` · ${sh.events[0].location}` : ""}</T>}
            </View>
          ))}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T size={12} color={c.muted}>{new Date(o.createdAt).toLocaleDateString()}</T>
            <Money cents={o.totalCents} />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
