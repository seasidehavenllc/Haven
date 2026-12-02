import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FlatList, Image, Pressable, ScrollView, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMe } from "@/lib/hooks";
import { Bell } from "@/components/Bell";
import { SideMenu } from "@/components/SideMenu";
import { ShopList } from "@/components/ShopList";
import { FeedPage } from "@/components/home/FeedPage";
import { LivesPage } from "@/components/home/LivesPage";
import { SellersPage } from "@/components/home/SellersPage";
import { StoresPage } from "@/components/home/StoresPage";
import { Avatar, Icon, T, useColors } from "@/components/ui";

const TABS = [
  { key: "lives", label: "LIVES" },
  { key: "stores", label: "Stores" },
  { key: "sellers", label: "Sellers" },
  { key: "following", label: "Following" },
  { key: "shop", label: "Shop" },
  { key: "foryou", label: "For You" },
] as const;
type Key = (typeof TABS)[number]["key"];

/**
 * Home: swipe (or tap) across the top tabs. Lives = shows live now and coming up; Stores = store cards with a
 * list/map view; Sellers = the people selling; Following = posts from people you follow; Shop = products;
 * For You = everyone's posts. Each tab loads the first time you open it, then stays put while you swipe.
 */
export default function Home() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { me } = useMe();
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState<Set<Key>>(() => new Set<Key>(["lives", "stores"]));
  const [menu, setMenu] = useState(false);
  const [mapMode, setMapMode] = useState(false);
  const pager = useRef<ScrollViewInstance>(null);
  const strip = useRef<ScrollViewInstance>(null);
  const tabX = useRef<Record<number, { x: number; w: number }>>({});
  const feeds = useRef<Partial<Record<Key, FlatList | null>>>({});

  const select = useCallback(
    (i: number, animate = true) => {
      setIndex(i);
      // Load this tab and its neighbours, so a swipe never lands on a blank page.
      setSeen((s) => {
        const keys = [i - 1, i, i + 1].filter((n) => n >= 0 && n < TABS.length).map((n) => TABS[n].key);
        return keys.every((k) => s.has(k)) ? s : new Set([...s, ...keys]);
      });
      pager.current?.scrollTo({ x: i * width, animated: animate });
    },
    [width],
  );
  // Keep the active tab label in view in the scrolling strip.
  useEffect(() => {
    const t = tabX.current[index];
    if (t) strip.current?.scrollTo({ x: Math.max(0, t.x - (width - t.w) / 2), animated: true });
  }, [index, width]);
  // Stay on the same tab when the phone rotates or the width changes.
  useEffect(() => {
    pager.current?.scrollTo({ x: index * width, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width]);

  const onSwipe = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index && i >= 0 && i < TABS.length) select(i, false);
  };
  const onMapMode = useCallback((on: boolean) => setMapMode(on), []);

  const page = (key: Key): ReactNode => {
    if (!seen.has(key)) return null;
    switch (key) {
      case "lives":
        return <LivesPage />;
      case "stores":
        return <StoresPage onMapMode={onMapMode} />;
      case "sellers":
        return <SellersPage />;
      case "following":
      case "foryou":
        return <FeedPage tab={key} listRef={(l) => (feeds.current[key] = l)} />;
      case "shop":
        return <ShopList />;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      {/* Top bar: your photo (menu), the Haven mark, search and the bell. Then the tab strip. */}
      <View style={{ paddingTop: insets.top, backgroundColor: c.paper, borderBottomWidth: 1, borderBottomColor: c.line }}>
        <View style={{ height: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 14 }}>
          <Pressable onPress={() => setMenu(true)} hitSlop={10} accessibilityLabel="Open menu" style={{ width: 90 }}>
            <Avatar uri={me?.user.avatarUrl} name={me?.user.displayName} size={32} />
          </Pressable>
          <Pressable onPress={() => feeds.current[TABS[index].key]?.scrollToOffset({ offset: 0, animated: true })} accessibilityLabel="Haven">
            <Image source={require("../../assets/mark.png")} style={{ width: 30, height: 30 }} accessibilityLabel="Haven" />
          </Pressable>
          <View style={{ width: 90, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 2 }}>
            <Pressable onPress={() => router.push("/search")} hitSlop={10} accessibilityLabel="Search" style={{ marginRight: 14 }}>
              <Icon name="search" size={22} color={c.ink} />
            </Pressable>
            <Bell />
          </View>
        </View>
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8 }}>
          {TABS.map((t, i) => (
            <Pressable
              key={t.key}
              onPress={() => (i === index ? feeds.current[t.key]?.scrollToOffset({ offset: 0, animated: true }) : select(i))}
              onLayout={(e) => (tabX.current[i] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width })}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === index }}
              style={{ paddingHorizontal: 11, paddingTop: 8, alignItems: "center" }}
            >
              <T size={16} weight={i === index ? "800" : "600"} color={i === index ? c.ink : c.muted}>{t.label}</T>
              <View style={{ height: 3, alignSelf: "stretch", marginHorizontal: 4, borderRadius: 2, marginTop: 9, backgroundColor: i === index ? c.brandLight : "transparent" }} />
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        scrollEnabled={!(mapMode && TABS[index].key === "stores")}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onSwipe}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
      >
        {TABS.map((t) => (
          <View key={t.key} style={{ width, flex: 1 }}>
            {page(t.key)}
          </View>
        ))}
      </ScrollView>

      <SideMenu open={menu} onClose={() => setMenu(false)} />
    </View>
  );
}
