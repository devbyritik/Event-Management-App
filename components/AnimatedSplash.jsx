import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

// Must match "imageWidth" in the expo-splash-screen plugin config in app.json
// so the handoff from the native splash is seamless.
const LOGO = 180;

// Tighter than before. Professional apps don't linger on the splash.
const MIN_SHOW_MS = 1100;

// Festangan brand colours (must match the splash backgroundColor in app.json).
const CREAM = '#FFF9F2';
// Sizes of the two splash pieces cut from the design (assets/images).
const WORDMARK = { w: 910, h: 200 };
const ARCHES = { w: 1440, h: 850 };

// Festangan splash: starts identical to the native splash (the arches "F" on
// cream), then the logo settles up, the "Festangan" wordmark fades in beneath
// it and the row of coral arches rises from the bottom.
export default function AnimatedSplash({ ready, onFinish }) {
  const { width } = useWindowDimensions();
  const archesHeight = (width * ARCHES.h) / ARCHES.w;
  const shownAt = useRef(0);
  const hidden = useRef(false);

  const logoOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.96);
  const textOpacity = useSharedValue(0);
  const exit = useSharedValue(0);

  // Hide the native splash as soon as our identical first frame is ready
  // so the viewer never sees a flash between the two.
  const onLayout = () => {
    if (hidden.current) return;
    hidden.current = true;
    shownAt.current = Date.now();
    SplashScreen.hideAsync().catch(() => {});

    logoOpacity.set(withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) }));
    logoScale.set(withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }));
    textOpacity.set(withDelay(240, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })));
  };

  useEffect(() => {
    if (!ready) return;
    const elapsed = shownAt.current ? Date.now() - shownAt.current : 0;
    const wait = Math.max(0, MIN_SHOW_MS - elapsed);
    const t = setTimeout(() => {
      exit.set(
        withTiming(1, { duration: 320, easing: Easing.in(Easing.quad) }, (done) => {
          if (done) scheduleOnRN(onFinish);
        })
      );
    }, wait);
    return () => clearTimeout(t);
  }, [ready, exit, onFinish]);

  const rootStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value }));
  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }, { translateY: -24 * textOpacity.value }],
  }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: 28 - 10 * textOpacity.value }],
  }));
  const archesStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - textOpacity.value) * archesHeight }],
  }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, rootStyle]} onLayout={onLayout} pointerEvents="none">
      <Animated.View style={logoStyle}>
        <Image source={require('../assets/images/splash-icon.png')} style={{ width: LOGO, height: LOGO }} />
      </Animated.View>
      <View style={styles.textBlock}>
        <Animated.Image
          source={require('../assets/images/splash-wordmark.png')}
          style={[{ width: 200, height: (200 * WORDMARK.h) / WORDMARK.w }, textStyle]}
          accessibilityLabel="Festangan"
        />
      </View>
      <Animated.View style={[styles.arches, archesStyle]}>
        <Image source={require('../assets/images/splash-arches.png')} style={{ width, height: archesHeight }} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center', zIndex: 999, overflow: 'hidden' },
  textBlock: { position: 'absolute', top: '57%', alignItems: 'center' },
  arches: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
