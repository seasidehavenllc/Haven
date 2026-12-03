import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { formatMoney, StaffRoleInfo, type StaffRole } from "@haven/shared";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Btn, Chip, Empty, ErrorNote, Field, Loading, T, s, useColors } from "@/components/ui";
import { OrderDetail, nice, type Staff } from "../admin";

/**
 * Staff help for one person, opened from their profile: account, contact details, orders, and the actions
 * this staff member's role allows (message, suspend or reactivate). The server checks every action.
 */
export default function AccountHelp() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const staff = useApi<Staff>("/admin/me");
  const user = useApi<any>(id ? `/admin/users/${id}` : null, [id]);
  const [order, setOrder] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<any>(null);

  if (staff.loading || user.loading) return <Loading />;
  if (staff.error || user.error) return <View style={s.screen}><ErrorNote error={staff.error ?? user.error} /></View>;
  const st = staff.data!;
  if (!st.role) return <View style={s.screen}><Empty title="Staff only">This area is for the Haven team.</Empty></View>;
  const u = user.data;
  const has = (p: string) => st.permissions.includes(p as any);
  if (order) return <OrderDetail id={order} staff={st} onBack={() => (setOrder(null), user.reload())} />;

  // Same rules as the server: owners manage staff accounts and bans.
  const canSetStatus = has("users.suspend") && (!u.staffRole || st.role === "OWNER") && (u.status !== "BANNED" || has("users.ban")) && u.status !== "DELETED";
  const setStatus = (status: "ACTIVE" | "SUSPENDED" | "BANNED") => {
    const what = status === "ACTIVE" ? "Reactivate" : status === "SUSPENDED" ? "Suspend" : "Ban";
    Alert.alert(`${what} @${u.handle}?`, status === "ACTIVE" ? "They can sign in and use Haven again." : "They're signed out everywhere and can't use Haven until reactivated.", [
      { text: "Cancel", style: "cancel" },
      {
        text: what,
        style: status === "ACTIVE" ? "default" : "destructive",
        onPress: async () => {
          setBusy(true);
          setErr(null);
          try {
            await api(`/admin/users/${u.id}`, { method: "PATCH", body: { status } });
            await user.reload();
          } catch (e) {
            setErr(e);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };
  const send = async () => {
    setErr(null);
    try {
      await api(`/admin/users/${u.id}/message`, { body: { body: msg } });
      setMsg("");
      setSent(true);
    } catch (e) {
      setErr(e);
    }
  };

  return (
    <ScrollView contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
      <View style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <T weight="800" size={17} lines={1} style={{ flexShrink: 1 }}>{u.displayName}</T>
          <Chip label={nice(u.status)} color={u.status === "ACTIVE" ? c.line : c.live} text={u.status === "ACTIVE" ? c.ink : "#fff"} />
        </View>
        <Pressable onPress={() => router.push(`/u/${u.handle}`)}><T size={14} color={c.brand}>@{u.handle}</T></Pressable>
        <T size={13} color={c.muted}>Joined {new Date(u.createdAt).toLocaleDateString()}</T>
        <T size={13}>{u.email}</T>
        {u.seller && <T size={13}>Seller: {u.seller.businessName} ({nice(u.seller.status)})</T>}
        {u.staffRole && <T size={13}>Staff: {StaffRoleInfo[u.staffRole as StaffRole].name}</T>}
        {u.addresses.map((a: any, i: number) => (
          <T key={a?.id ?? i} size={13} color={c.muted}>{[a.name, a.line1, a.line2, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(", ")}</T>
        ))}
        {u.piiMasked && <T size={12} color={c.muted}>Contact details are hidden for your role.</T>}
      </View>

      {has("orders.view") && (
        <View style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
          <T weight="700">Recent orders</T>
          {!u.orders.length && <T size={13} color={c.muted}>No orders.</T>}
          {u.orders.map((o: any) => (
            <Pressable key={o.id} onPress={() => setOrder(o.id)} style={{ paddingVertical: 6 }} accessibilityRole="button">
              <T size={14}>#{o.id.slice(-6)} · {o.seller.businessName} · {formatMoney(o.totalCents)}</T>
              <T size={12} color={c.muted}>{nice(o.status)} · {new Date(o.createdAt).toLocaleDateString()}</T>
            </Pressable>
          ))}
        </View>
      )}

      {has("users.message") && u.status !== "DELETED" && (
        <View style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
          <T weight="700">Message @{u.handle} from Haven support</T>
          <Field value={msg} onChangeText={(t) => { setMsg(t); setSent(false); }} multiline style={{ minHeight: 80, paddingTop: 10 }} />
          <Btn title={sent ? "Sent" : "Send"} disabled={msg.trim().length < 2} onPress={send} />
        </View>
      )}

      {canSetStatus && (
        <View style={[s.card, { borderColor: c.line, backgroundColor: c.card }]}>
          <T weight="700">Account</T>
          {u.status === "ACTIVE" ? (
            <Btn kind="danger" title="Suspend account" busy={busy} onPress={() => setStatus("SUSPENDED")} />
          ) : (
            <Btn title="Reactivate account" busy={busy} onPress={() => setStatus("ACTIVE")} />
          )}
          {has("users.ban") && u.status !== "BANNED" && <Btn kind="ghost" title="Ban permanently" busy={busy} onPress={() => setStatus("BANNED")} />}
        </View>
      )}
      <ErrorNote error={err} />
    </ScrollView>
  );
}
