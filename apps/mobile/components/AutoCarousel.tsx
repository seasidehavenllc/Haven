import { Children, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Easing, PanResponder, View, useWindowDimensions } from "react-native";

/**
 * A horizontal row that drifts along slowly and smoothly, forever (a marquee, like the CSS ticker on the website).
 *
 * The drift runs entirely on the native UI thread (Animated + useNativeDriver, one seamless native loop), so it
 * never stutters when JavaScript is busy. The old version moved a ScrollView with scrollTo() every frame, which
 * iOS rounded to whole pixels and throttled, so the row crept or barely moved.
 *
 * People can still drag and fling it; it stops while they touch it and glides on again shortly after they let go.
 * Taps still reach the cards. Every child must be `itemWidth` wide. If everything already fits on screen, or the
 * phone has Reduce Motion on, it just sits still (and can still be dragged when it overflows).
 */
export function AutoCarousel({ children, itemWidth, gap = 8, speed = 60, inset = 16 }: {
  children: ReactNode;
  itemWidth: number;
  gap?: number;
  /** Drift speed in points per second (60 matches the ticker on the studios website). */
  speed?: number;
  /** Side padding; the row bleeds out by this much so cards run to the screen edge. */
  inset?: number;
}) {
  const { width: screen } = useWindowDimensions();
  const items = Children.toArray(children);
  const setWidth = items.length * (itemWidth + gap); // one full copy, including the gap after its last card
  const moves = setWidth > screen - inset; // nothing to move if it all fits
  const [active, setActive] = useState(AppState.currentState === "active");
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const rm = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { sub.remove(); rm.remove(); };
  }, []);

  // distance travelled = phase * setWidth + shift; shown position = -(distance mod setWidth).
  // `phase` loops 0 -> 1 natively (0 and 1 look identical, so the loop has no seam). `shift` holds everything else:
  // where the drift stopped when someone touched it, plus how far they dragged or flung it.
  const phase = useRef(new Animated.Value(0)).current;
  const shift = useRef(new Animated.Value(0)).current;
  const shiftNow = useRef(0);
  const loop = useRef<Animated.CompositeAnimation | null>(null);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const flinging = useRef(false);
  const auto = moves && active && !reduceMotion;

  const translateX = useMemo(
    () => (setWidth > 0
      ? Animated.multiply(Animated.modulo(Animated.add(Animated.multiply(phase, setWidth), shift), setWidth), -1)
      : new Animated.Value(0)),
    [phase, shift, setWidth],
  );

  const clearTimer = () => { if (resumeTimer.current) { clearTimeout(resumeTimer.current); resumeTimer.current = null; } };

  const start = () => {
    clearTimer();
    if (!auto || held.current || flinging.current || loop.current) return;
    phase.setValue(0);
    loop.current = Animated.loop(
      Animated.timing(phase, { toValue: 1, duration: (setWidth / speed) * 1000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.current.start();
  };

  // Freeze exactly where it is: fold the drift so far into `shift` and stop the loop.
  const pause = () => {
    clearTimer();
    shift.stopAnimation((s) => { shiftNow.current = s; });
    if (!loop.current) return;
    loop.current.stop();
    loop.current = null;
    phase.stopAnimation((p) => {
      shiftNow.current = (shiftNow.current + p * setWidth) % setWidth;
      shift.setValue(shiftNow.current);
      phase.setValue(0);
    });
  };

  const resumeSoon = (ms = 1500) => {
    clearTimer();
    resumeTimer.current = setTimeout(start, ms);
  };

  useEffect(() => {
    if (auto) start(); else pause();
    return () => { clearTimer(); loop.current?.stop(); loop.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, setWidth, speed]);

  const dragFrom = useRef(0);
  const pan = useMemo(() => PanResponder.create({
    // Only take over for a clear sideways drag, so taps and vertical page scrolls still work.
    onMoveShouldSetPanResponder: (_, g) => moves && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
    onPanResponderGrant: () => { held.current = true; pause(); dragFrom.current = shiftNow.current; },
    onPanResponderMove: (_, g) => { shiftNow.current = dragFrom.current - g.dx; shift.setValue(shiftNow.current); },
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, g) => release(g.vx),
    onPanResponderTerminate: (_, g) => release(g.vx),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [moves, setWidth, auto]);

  const release = (vx: number) => {
    held.current = false;
    if (Math.abs(vx) < 0.1) { resumeSoon(); return; }
    flinging.current = true;
    Animated.decay(shift, { velocity: -vx, deceleration: 0.997, useNativeDriver: true }).start(() => {
      flinging.current = false;
      shift.stopAnimation((s) => { shiftNow.current = s; });
      if (!held.current) resumeSoon();
    });
  };

  const row = (copy: number) => items.map((child, i) => (
    <View key={`${copy}-${i}`} style={{ width: itemWidth, marginRight: gap }}>{child}</View>
  ));

  if (!moves) {
    return <View style={{ flexDirection: "row", paddingHorizontal: inset, marginHorizontal: -inset }}>{row(0)}</View>;
  }

  // Enough copies to always cover the screen while the row slides one copy's width.
  const copies = Math.ceil((screen + inset) / setWidth) + 1;
  return (
    <View
      style={{ marginHorizontal: -inset, overflow: "hidden" }}
      // Hold to stop: a finger down freezes it in place; letting go (without a drag) resumes after a moment.
      onTouchStart={() => { held.current = true; pause(); }}
      onTouchEnd={() => { if (held.current) { held.current = false; resumeSoon(); } }}
      onTouchCancel={() => { if (held.current) { held.current = false; resumeSoon(); } }}
      {...pan.panHandlers}
    >
      <Animated.View
        style={{ flexDirection: "row", paddingLeft: inset, transform: [{ translateX }] }}
        renderToHardwareTextureAndroid
      >
        {Array.from({ length: copies }, (_, k) => row(k))}
      </Animated.View>
    </View>
  );
}
