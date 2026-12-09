import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Brand } from '../constants/brand';

// Must match "imageWidth" in the expo-splash-screen plugin config in app.json
// so the handoff from the native splash is seamless.
const LOGO = 180;

// Tighter than before. Professional apps don't linger on the splash.
const MIN_SHOW_MS = 1100;

// Minimal, confident splash: the logo fades in and settles, then the brand
// text slides up beneath it. No glow, no rotation, no rainbow gradient.
export default function AnimatedSplash({ ready, onFinish }) {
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

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, rootStyle]} onLayout={onLayout} pointerEvents="none">
      <Animated.View style={logoStyle}>
        <Image source={require('../assets/images/splash-icon.png')} style={{ width: LOGO, height: LOGO }} />
      </Animated.View>
      <View style={styles.textBlock}>
        <Animated.Text style={[styles.title, textStyle]}>HECKFEST</Animated.Text>
        <Animated.Text style={[styles.tagline, textStyle]}>DISCOVER · COMPETE · CELEBRATE</Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: Brand.hero, alignItems: 'center', justifyContent: 'center', zIndex: 999 },
  textBlock: { position: 'absolute', top: '58%', alignItems: 'center' },
  title: { color: Brand.heroText, fontSize: 24, fontWeight: '800', letterSpacing: 7 },
  tagline: { color: Brand.heroTextMuted, fontSize: 10.5, marginTop: 10, letterSpacing: 2.6, fontWeight: '600' },
});
