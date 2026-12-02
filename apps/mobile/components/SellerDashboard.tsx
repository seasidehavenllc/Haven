import { formatMoney } from "@haven/shared";
import { router, useFocusEffect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { GoLive } from "./GoLive";
import { Bell } from "./Bell";
import { useApi, useMe } from "@/lib/hooks";
import { Avatar, Icon, Loading, Row, T, s, useColors, type IconName } from "./ui";

const SITE = "https://sales.seasidehavenllc.com";

/** Dashboard header: messages, notifications and settings. Use as the Dashboard tab's headerRight. */
export function DashboardActions() {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
      <Pressable onPress={() => router.push("/messages")} accessibilityLabel="Messages" hitSlop={10}>
        <Icon name="chatbubble-ellipses-outline" size={23} color={c.ink} />
      </Pressable>
      <View style={{ marginRight: -14 }}>
        <Bell />
      </View>
      <Pressable onPress={() => router.push("/settings")} accessibilityLabel="Settings" hitSlop={10} style={{ marginRight: 14 }}>
        <Icon name="settings-outline" size={23} color={c.ink} />
      </Pressable>
    </View>
  );
}

const openWeb = (path: string) => WebBrowser.openBrowserAsync(`${SITE}${path}`);

export default function SellerDashboard() {
  const { me, ready } = useMe();
  // The app only shows the tabs to signed-in people (app/_layout.tsx).
  if (!ready || !me) return <Loading />;
  return <Dashboard />;
}

/** Seller dashboard: welcome, stats, a Getting Started checklist, go live, and tiles for everything else. */
function Dashboard() {
  const c = useColors();
  const { me } = useMe();
  const u = me!.user;
  const seller = me!.canSell;
  const products = useApi<any[]>(seller ? "/seller/products" : null);
  const earnings = useApi<any>(seller ? "/seller/earnings" : null);
  const sales = useApi<any[]>(seller ? "/seller/orders" : null);
  const shipping = useApi<any>(seller ? "/seller/shipping" : null);
  const payouts = useApi<any>(seller ? "/seller/payouts/account" : null);
  const shows = useApi<any[]>(seller ? "/seller/streams" : null);
  const all = [products, earnings, sales, shipping, payouts, shows];
  const reload = () => all.forEach((q) => q.reload());
  // Refresh when coming back from Sell, Payouts or the web, so finished steps tick off.
  const first = useRef(true);
  useFocusEffect(useCallback(() => {
    if (first.current) first.current = false;
    else reload();
  }, [products.reload, earnings.reload, sales.reload, shipping.reload, payouts.reload, shows.reload]));

  const productCount = products.data?.length;
  const newSales = sales.data?.filter((o) => o.status === "PAID").length;
  const steps: Step[] = [
    { label: "Complete your profile", done: !!(u.avatarUrl && u.bio), onPress: () => router.push("/profile/edit") },
    { label: "Add your first product", done: !!productCount, onPress: () => router.push("/sell") },
    { label: "Configure shipping", done: !!shipping.data?.fromAddressComplete, onPress: () => openWeb("/seller/shipping") },
    { label: "Connect payment account", done: payouts.data?.status === "active", onPress: () => router.push("/payouts") },
    { label: "Go live", done: !!shows.data?.some((x) => x.status !== "SCHEDULED"), onPress: () => router.push("/sell") },
  ];
  const stepsLoaded = !!(products.data && shipping.data && payouts.data && shows.data);

  return (
    <ScrollView contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
      <Pressable
        onPress={() => router.push(`/u/${u.handle}`)}
        accessibilityRole="button"
        accessibilityLabel="Open your profile"
        style={({ pressed }) => [s.card, { borderColor: c.line, backgroundColor: c.card, flexDirection: "row", alignItems: "center", gap: 14, opacity: pressed ? 0.8 : 1 }]}
      >
        <Avatar uri={u.avatarUrl} name={u.displayName} size={54} />
        <View style={{ flex: 1, gap: 4 }}>
          <T size={18} weight="800" lines={1}>Welcome, {u.displayName}</T>
          <View style={[s.chip, { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: seller ? "#0f2a33" : c.line }]}>
            <Icon name={seller ? "storefront" : "bag-handle"} size={12} color={seller ? c.brandLight : c.muted} />
            <T size={12} weight="700" color={seller ? c.brandLight : c.muted}>{seller ? "Seller mode active" : `@${u.handle}`}</T>
          </View>
        </View>
        <Icon name="chevron-forward" size={20} color={c.muted} />
      </Pressable>

      {seller ? (
        <>
          <View style={{ flexDirection: "row", borderRadius: 18, borderWidth: 1, borderColor: c.brand, backgroundColor: "#0a1d26", paddingVertical: 16 }}>
            <Stat value={productCount == null ? "—" : String(productCount)} label="Products" />
            <Stat value={earnings.data ? formatMoney(earnings.data.totals.grossCents) : "—"} label="Total sales" border />
            <Stat value={newSales == null ? "—" : String(newSales)} label="New sales" border highlight={!!newSales} />
          </View>
          {stepsLoaded && <GettingStarted userId={u.id} steps={steps} />}
          <GoLive compact />
          <Grid>
            <Tile icon="storefront-outline" title="My store" sub="Storefront" onPress={() => router.push(`/u/${u.handle}`)} />
            <Tile icon="pricetags-outline" title="Products" sub="Add and manage" onPress={() => router.push("/sell")} />
            <Tile icon="bar-chart-outline" title="My sales" sub="Earnings" onPress={() => router.push("/earnings")} />
            <Tile icon="receipt-outline" title="Sales orders" sub={newSales ? `${newSales} to ship` : "Fulfil and ship"} onPress={() => openWeb("/seller/orders")} />
            <Tile icon="wallet-outline" title="Payouts" sub="Bank and cash out" onPress={() => router.push("/payouts")} />
            <Tile icon="cube-outline" title="Shipping" sub="Rates and address" onPress={() => openWeb("/seller/shipping")} />
          </Grid>
        </>
      ) : (
        <Pressable onPress={() => router.push("/sell")} style={[s.card, { borderColor: c.brand, backgroundColor: "#0a1d26", flexDirection: "row", alignItems: "center", gap: 12 }]} accessibilityRole="button">
          <Icon name="rocket-outline" size={24} color={c.brandLight} />
          <View style={{ flex: 1 }}>
            <T weight="800">Become a seller</T>
            <T size={13} color={c.muted}>Open a shop, list items and go live.</T>
          </View>
          <Icon name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      )}

      <Grid>
        <Tile icon="bag-check-outline" title="My orders" sub="Purchases" onPress={() => router.push("/orders")} />
        <Tile icon="cart-outline" title="Cart" sub="Checkout" onPress={() => router.push("/cart")} />
        <Tile icon="chatbubbles-outline" title="Messages" sub="Inbox" onPress={() => router.push("/messages")} />
        <Tile icon="create-outline" title="Edit profile" sub="Photo and bio" onPress={() => router.push("/profile/edit")} />
      </Grid>

      {u.staffRole && (
        <View style={{ borderRadius: 18, borderWidth: 1, borderColor: c.brand, backgroundColor: c.card, overflow: "hidden" }}>
          <Row icon="shield-half-outline" label={`Admin · ${u.staffRole === "OWNER" ? "Owner" : u.staffRole === "MANAGER" ? "Manager" : "Customer support"}`} onPress={() => router.push("/admin")} />
        </View>
      )}
      <View style={{ borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, overflow: "hidden" }}>
        <Row icon="settings-outline" label="Settings" onPress={() => router.push("/settings")} />
      </View>
    </ScrollView>
  );
}

function Stat({ value, label, border, highlight }: { value: string; label: string; border?: boolean; highlight?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 2, borderLeftWidth: border ? 1 : 0, borderLeftColor: c.line, paddingHorizontal: 4 }}>
      <T size={20} weight="800" lines={1} color={highlight ? c.brandLight : c.ink}>{value}</T>
      <T size={12} color={c.muted}>{label}</T>
    </View>
  );
}

type Step = { label: string; done: boolean; onPress: () => void };

/** Setup checklist; hides itself when finished, and can be dismissed (remembered per account). */
function GettingStarted({ userId, steps }: { userId: string; steps: Step[] }) {
  const c = useColors();
  const key = `haven.gettingStarted.dismissed.${userId}`;
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    SecureStore.getItemAsync(key).then((v) => setDismissed(v === "1")).catch(() => setDismissed(false));
  }, [key]);
  const done = steps.filter((x) => x.done).length;
  if (dismissed !== false || done === steps.length) return null;
  const next = steps.findIndex((x) => !x.done);
  return (
    <View style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T size={17} weight="800">Getting started</T>
        <Pressable
          hitSlop={10}
          accessibilityLabel="Hide getting started"
          onPress={() => (setDismissed(true), SecureStore.setItemAsync(key, "1").catch(() => {}))}
        >
          <Icon name="close" size={20} color={c.muted} />
        </Pressable>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: c.line, overflow: "hidden" }}>
        <View style={{ width: `${(done / steps.length) * 100}%`, height: 6, borderRadius: 3, backgroundColor: c.brand }} />
      </View>
      <T size={12} color={c.muted}>{done} of {steps.length} complete</T>
      {steps.map((x, i) => (
        <Pressable
          key={x.label}
          onPress={x.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${x.label}${x.done ? ", done" : ""}`}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}
        >
          {x.done ? (
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.ok, alignItems: "center", justifyContent: "center" }}>
              <Icon name="checkmark" size={15} color="#03060a" />
            </View>
          ) : (
            <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: i === next ? c.brandLight : c.line }} />
          )}
          <T style={{ flex: 1, textDecorationLine: x.done ? "line-through" : "none" }} color={x.done ? c.muted : c.ink} weight={i === next ? "700" : "500"}>{x.label}</T>
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Pressable>
      ))}
    </View>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>{children}</View>;

function Tile({ icon, title, sub, onPress }: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [s.card, { width: "48.3%", borderColor: c.line, backgroundColor: c.card, gap: 14, paddingVertical: 16, opacity: pressed ? 0.8 : 1 }]}
    >
      <Icon name={icon} size={26} color={c.brandLight} />
      <View>
        <T weight="700" lines={1}>{title}</T>
        <T size={12} color={c.muted} lines={1}>{sub}</T>
      </View>
    </Pressable>
  );
}
