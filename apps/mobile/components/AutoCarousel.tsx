import { Children, ReactNode, useEffect, useRef, useState } from "react";
import { AppState, ScrollView, ScrollViewInstance, View, useWindowDimensions } from "react-native";

/**
 * A horizontal row that drifts along slowly and smoothly, forever (a marquee, not a card-by-card swipe).
 * People can still drag and fling it freely; it stops while they touch it and glides on again shortly after
 * they let go. Every child must be `itemWidth` wide. If everything already fits on screen it just sits still.
 */
export function AutoCarousel({ children, itemWidth, gap = 8, speed = 28, inset = 16 }: {
  children: ReactNode;
  itemWidth: number;
  gap?: number;
  /** Drift speed in points per second. */
  speed?: number;
  /** Side padding; the row bleeds out by this much so cards run to the screen edge. */
  inset?: number;
}) {
  const { width: screen } = useWindowDimensions();
  const items = Children.toArray(children);
  const setWidth = items.length * (itemWidth + gap);
  const moves = setWidth > screen - inset; // nothing to move if it all fits
  const ref = useRef<ScrollViewInstance>(null);
  const x = useRef(setWidth); // start on the middle copy so it can be dragged either way
  const touching = useRef(false);
  const dragging = useRef(false);
  const resumeAt = useRef(0);
  const lastMove = useRef(0);
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);

  // Three identical copies back to back. Keeping the position inside the middle copy (jumping by exactly one
  // copy, which looks identical) makes the row seem endless in both directions.
  const normalize = () => {
    let n = x.current;
    while (n >= 2 * setWidth) n -= setWidth;
    while (n < setWidth) n += setWidth;
    if (n !== x.current) {
      x.current = n;
      ref.current?.scrollTo({ x: n, animated: false });
    }
  };

  useEffect(() => {
    if (!moves || !active) return;
    let frame = 0;
    let last = 0;
    const tick = (t: number) => {
      const dt = last ? Math.min(t - last, 64) : 0; // cap so a dropped frame doesn't lurch
      last = t;
      // Safety net: if a fling ended without telling us, let go anyway.
      if (dragging.current && !touching.current && Date.now() - lastMove.current > 800) dragEnd();
      if (!touching.current && !dragging.current && Date.now() >= resumeAt.current) {
        x.current += (speed * dt) / 1000;
        if (x.current >= 2 * setWidth) x.current -= setWidth;
        ref.current?.scrollTo({ x: x.current, animated: false });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moves, active, speed, setWidth]);

  const letGo = () => { normalize(); resumeAt.current = Date.now() + 1500; };
  const touchEnd = () => { touching.current = false; if (!dragging.current) letGo(); };
  const dragStart = () => { dragging.current = true; lastMove.current = Date.now(); };
  const dragEnd = () => { dragging.current = false; letGo(); };

  const all = moves ? [...items, ...items, ...items] : items;
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEnabled={moves}
      contentOffset={moves ? { x: setWidth, y: 0 } : undefined}
      // Only listen to the scroll position while a person is moving it; while drifting we already know it.
      onScroll={(e) => { if (dragging.current) { x.current = e.nativeEvent.contentOffset.x; lastMove.current = Date.now(); } }}
      scrollEventThrottle={16}
      onTouchStart={() => { touching.current = true; }}
      onTouchEnd={touchEnd}
      onTouchCancel={touchEnd}
      onScrollBeginDrag={dragStart}
      onScrollEndDrag={(e) => {
        x.current = e.nativeEvent.contentOffset.x;
        // A fling keeps going; wait for it to stop. A plain release lets go now.
        if (!e.nativeEvent.velocity || Math.abs(e.nativeEvent.velocity.x) < 0.05) dragEnd();
      }}
      onMomentumScrollBegin={dragStart}
      onMomentumScrollEnd={(e) => { x.current = e.nativeEvent.contentOffset.x; dragEnd(); }}
      contentContainerStyle={{ gap, paddingHorizontal: inset }}
      style={{ marginHorizontal: -inset }}
    >
      {all.map((child, i) => <View key={i} style={{ width: itemWidth }}>{child}</View>)}
    </ScrollView>
  );
}
