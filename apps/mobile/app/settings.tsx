import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { api, logout } from "@/lib/api";
import { useApi, useMe } from "@/lib/hooks";
import { Btn, Loading, Row, T, s, useColors } from "@/components/ui";

const SITE = "https://sales.seasidehavenllc.com";

function Group({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.card, overflow: "hidden" }}>{children}</View>;
}

function Divider() {
  const c = useColors();
  return <View style={{ height: 1, backgroundColor: c.line, marginLeft: 46 }} />;
}

function BlockedPeople() {
  const c = useColors();
  const { reload } = useMe();
  const [open, setOpen] = useState(false);
  const list = useApi<any[]>(open ? "/me/blocks" : null);
  return (
    <Group>
      <Row icon="ban-outline" label={open ? "Hide blocked people" : "Blocked people"} onPress={() => setOpen(!open)} />
      {open && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
          {list.loading ? (
            <Loading />
          ) : !list.data?.length ? (
            <T size={13} color={c.muted}>You haven't blocked anyone.</T>
          ) : (
            list.data.map((b) => (
              <View key={b.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <T>@{b.handle}</T>
                <Btn kind="ghost" title="Unblock" onPress={async () => (await api(`/users/${b.handle}/block`, { method: "DELETE" }), await Promise.all([list.reload(), reload()]))} />
              </View>
            ))
          )}
        </View>
      )}
    </Group>
  );
}

export default function Settings() {
  const { me } = useMe();
  if (!me) return <Loading />;
  return (
    <ScrollView contentContainerStyle={s.screen}>
      <Group>
        <Row icon="create-outline" label="Edit profile" onPress={() => router.push("/profile/edit")} />
        <Divider />
        <Row icon="notifications-outline" label="Notifications" onPress={() => router.push("/notifications")} />
        <Divider />
        <Row icon={me.canSell ? "radio-outline" : "rocket-outline"} label={me.canSell ? "Sell & go live" : "Become a seller"} onPress={() => router.push("/sell")} />
        {me.canSell && (
          <>
            <Divider />
            <Row icon="wallet-outline" label="Payouts" onPress={() => router.push("/payouts")} />
          </>
        )}
      </Group>
      <Group>
        <Row icon="shield-checkmark-outline" label="Privacy policy" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)} />
        <Divider />
        <Row icon="document-text-outline" label="Terms" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms`)} />
      </Group>
      <BlockedPeople />
      <Group>
        <Row icon="log-out-outline" label="Log out" onPress={logout} />
        <Divider />
        <Row icon="trash-outline" label="Delete account" tone="danger" onPress={() => router.push("/delete-account")} />
      </Group>
    </ScrollView>
  );
}
