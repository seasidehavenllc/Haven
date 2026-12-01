import { Children, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { AppState, NativeScrollEvent, NativeSyntheticEvent, ScrollView, ScrollViewInstance, View, useWindowDimensions } from "react-native";

/**
 * A horizontal row that swipes itself one card at a time and loops forever. People can still drag it;
 * it pauses while they touch it and eases back into auto-swiping about 6 seconds after they let go.
 * Every child must be `itemWidth` wide. If everything already fits on screen it just sits still.
 */
export function AutoCarousel({ children, itemWidth, gap = 8, interval = 2600, inset = 16 }: {
  children: ReactNode;
  itemWidth: number;
  gap?: number;
  interval?: number;
  /** Side padding; the row bleeds out by this much so cards run to the screen edge. */
  inset?: number;
}) {
  const { width: screen } = useWindowDimensions();
  const items = Children.toArray(children);
  const step = itemWidth + gap;
  const setWidth = items.length * step;
  const moves = setWidth > screen - inset; // nothing to swipe if it all fits
  const ref = useRef<ScrollViewInstance>(null);
  const x = useRef(0);
  const held = useRef(false);
  const resumeAt = useRef(0);
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);

  // Two copies back to back: when we pass the end of the first copy, jump back by one copy (no animation)
  // and it looks like the row never ends.
  const wrap = useCallback(() => {
    if (x.current >= setWidth) {
      x.current -= setWidth;
      ref.current?.scrollTo({ x: x.current, animated: false });
    }
  }, [setWidth]);

  useEffect(() => {
    if (!moves || !active) return;
    const t = setInterval(() => {
      if (held.current || Date.now() < resumeAt.current) return;
      wrap();
      const next = (Math.round(x.current / step) + 1) * step;
      ref.current?.scrollTo({ x: next, animated: true });
    }, interval);
    return () => clearInterval(t);
  }, [moves, active, step, interval, wrap]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => { x.current = e.nativeEvent.contentOffset.x; };
  const pause = () => { held.current = true; };
  const resume = () => { held.current = false; resumeAt.current = Date.now() + 6000; };

  const all = moves ? [...items, ...items] : items;
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEnabled={moves}
      snapToInterval={moves ? step : undefined}
      decelerationRate="fast"
      onScroll={onScroll}
      scrollEventThrottle={32}
      onTouchStart={pause}
      onTouchEnd={resume}
      onScrollBeginDrag={pause}
      onScrollEndDrag={resume}
      onMomentumScrollEnd={wrap}
      contentContainerStyle={{ gap, paddingHorizontal: inset }}
      style={{ marginHorizontal: -inset }}
    >
      {all.map((child, i) => <View key={i} style={{ width: itemWidth }}>{child}</View>)}
    </ScrollView>
  );
}
