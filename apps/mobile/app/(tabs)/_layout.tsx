import { Tabs } from "expo-router";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar, Icon, type IconName, useColors } from "@/components/ui";
import { DashboardActions } from "@/components/SellerDashboard";
import { Bell } from "@/components/Bell";
import { useMe } from "@/lib/hooks";
import { openCreate } from "@/lib/create";

/** Filled icon on the active tab, outline on the others, with a small dot under the active one. */
const icon =
  (name: IconName) =>
  ({ color, focused, size }: { color: any; focused: boolean; size: number }) => (
    <View style={{ alignItems: "center" }}>
      <Icon name={(focused ? name : `${name}-outline`) as IconName} size={size + 2} color={color} />
      <Dot on={focused} />
    </View>
  );

function Dot({ on }: { on: boolean }) {
  const c = useColors();
  return <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 4, backgroundColor: on ? c.brandLight : "transparent" }} />;
}

/** The raised + in the middle: go live, list an item or post (or become a seller). */
function CreateButton() {
  const c = useColors();
  const { me } = useMe();
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Pressable
        onPress={() => openCreate(me)}
        accessibilityRole="button"
        accessibilityLabel={me?.canSell ? "Create: go live, list an item or post" : "Create: post or become a seller"}
        style={({ pressed }) => ({
          marginTop: -22,
          width: 62,
          height: 62,
          borderRadius: 31,
          backgroundColor: c.live,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 4,
          borderColor: c.card,
          transform: [{ scale: pressed ? 0.94 : 1 }],
          shadowColor: c.live,
          shadowOpacity: 0.45,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
        })}
      >
        <Icon name="add" size={34} color="#fff" />
      </Pressable>
    </View>
  );
}

/**
 * Bottom tabs: Home, Community, the raised + (go live / list / post), Dashboard, Profile. Icons only.
 * Shop, the live feed and videos live on Home's top tabs and open as their own screens.
 */
export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.brandLight,
        tabBarInactiveTintColor: c.muted,
        tabBarShowLabel: false,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line, height: 58 + insets.bottom, paddingTop: 8 },
        headerStyle: { backgroundColor: c.paper },
        headerShadowVisible: false,
        headerTintColor: c.ink,
        headerTitleStyle: { fontWeight: "700" },
        sceneStyle: { backgroundColor: c.paper },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", headerShown: false, tabBarIcon: icon("home") }} />
      <Tabs.Screen name="community" options={{ title: "Community", headerRight: () => <Bell />, tabBarIcon: icon("people") }} />
      <Tabs.Screen name="create" options={{ title: "Create", tabBarButton: () => <CreateButton /> }} listeners={{ tabPress: (e) => e.preventDefault() }} />
      <Tabs.Screen name="dashboard" options={{ title: "Dashboard", headerTitle: "Dashboard", headerRight: () => <DashboardActions />, tabBarIcon: icon("stats-chart") }} />
      <Tabs.Screen
        name="account"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, focused, size }) => (
            <View style={{ alignItems: "center" }}>
              {me ? (
                <View style={{ borderRadius: 999, borderWidth: 2, borderColor: focused ? c.brandLight : "transparent", padding: 1 }}>
                  <Avatar uri={me.user.avatarUrl} name={me.user.displayName} size={size - 2} />
                </View>
              ) : (
                <Icon name={focused ? "person" : "person-outline"} size={size + 2} color={color} />
              )}
              <Dot on={focused} />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}
