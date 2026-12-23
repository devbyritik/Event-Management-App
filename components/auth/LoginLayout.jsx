import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Login-only shell — "Festival Ticket" theme.
// A soft blush canvas with pastel blobs, a bouncing logo surrounded by
// colourful floating event icons, and a login card shaped like an event
// ticket (dashed tear line + side notches).
//
// Keyboard safety (Android): every animation changes only opacity and
// transform — never size, padding or layout — and none uses Reanimated
// `entering` layout animations. All looping motion pauses while a field is
// focused or the keyboard is open. With "reduce motion" on, nothing moves.

export const LoginTheme = {
  canvas: '#FBF3F8',
  ink: '#1F1A3D',
  inkMuted: '#5B5675',
  violet: '#4F46E5',
  button: ['#6366F1', '#4338CA'],
};

const BUBBLES = [
  // Each icon is a Festangan feature.
  { icon: 'ticket', color: '#FB7185', size: 52, pos: { top: 14, left: '5%' }, tilt: -12, period: 2200 },        // QR entry tickets
  { icon: 'trophy', color: '#F59E0B', size: 46, pos: { top: 120, left: '1%' }, tilt: 8, period: 2600 },         // results & leaderboard
  { icon: 'chatbubbles', color: '#38BDF8', size: 34, pos: { top: 72, left: '22%' }, tilt: -6, period: 1900 },   // messages
  { icon: 'calendar', color: '#8B5CF6', size: 50, pos: { top: 10, right: '6%' }, tilt: 10, period: 2400 },      // events
  { icon: 'people', color: '#10B981', size: 46, pos: { top: 122, right: '2%' }, tilt: -8, period: 2800 },       // teams
  { icon: 'ribbon', color: '#F472B6', size: 34, pos: { top: 68, right: '21%' }, tilt: 6, period: 2100 },        // certificates
];

const OUT = Easing.out(Easing.cubic);
const SWAY = Easing.inOut(Easing.sin);
const POP = { damping: 9, stiffness: 160, mass: 0.8 };

// 0 → 1 once after `delay`. `spring` gives a bouncy pop. Starts at 1 when motion is reduced.
function useEntrance(delay, reduce, { duration = 500, spring = false } = {}) {
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    p.set(withDelay(delay, spring ? withSpring(1, POP) : withTiming(1, { duration, easing: OUT })));
  }, [p, delay, duration, spring, reduce]);
  return p;
}

// Endless 0 ↔ 1 sway that stops while `active` is false.
function useLoop(active, duration, delay = 0) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(t);
      return;
    }
    t.set(withDelay(delay, withRepeat(withTiming(1, { duration, easing: SWAY }), -1, true)));
    return () => cancelAnimation(t);
  }, [t, active, duration, delay]);
  return t;
}

function Bubble({ icon, color, size, pos, tilt, period, index, active, reduce }) {
  const pop = useEntrance(250 + index * 110, reduce, { spring: true });
  const bob = useLoop(active, period, index * 150);
  const anim = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.value * 1.4),
    transform: [
      { translateY: (bob.value - 0.5) * 12 },
      { rotate: `${tilt + (bob.value - 0.5) * 10}deg` },
      { scale: pop.value },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.bubble, { width: size, height: size, borderRadius: size * 0.36, backgroundColor: color, shadowColor: color }, pos, anim]}
    >
      <Ionicons name={icon} size={size * 0.46} color="#FFFFFF" />
    </Animated.View>
  );
}

// `compact` (used by Sign-up) shrinks the logo stage, title and card padding.
export default function LoginLayout({ heading, typing = false, compact = false, footer, children }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const active = !reduce && !typing && !keyboardOpen;

  const logo = useEntrance(60, reduce, { spring: true });
  const breathe = useLoop(active, 2000, 900);
  const title = useEntrance(380, reduce, { duration: 450 });
  const card = useEntrance(520, reduce, { duration: 560 });
  const foot = useEntrance(950, reduce, { duration: 400 });

  const logoStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, logo.value * 1.5),
    transform: [{ translateY: (1 - logo.value) * -40 }, { scale: (0.4 + logo.value * 0.6) * (1 + breathe.value * 0.04) }],
  }));
  const titleStyle = useAnimatedStyle(() => ({ opacity: title.value, transform: [{ translateY: (1 - title.value) * 12 }] }));
  const cardStyle = useAnimatedStyle(() => ({ opacity: card.value, transform: [{ translateY: (1 - card.value) * 60 }] }));
  const footStyle = useAnimatedStyle(() => ({ opacity: foot.value }));

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Static pastel blobs — kept away from the ticket notches. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[styles.blob, { top: -90, right: -70, width: 260, height: 260, backgroundColor: '#FFE1CC' }]} />
        <View style={[styles.blob, { top: 60, left: -110, width: 220, height: 220, backgroundColor: '#E9DDFF' }]} />
        <View style={[styles.blob, { bottom: -120, right: -60, width: 280, height: 280, backgroundColor: '#FFD9E8' }]} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={compact ? styles.stageCompact : null}>
            <View style={[styles.stage, compact && styles.stageScaled]}>
              {BUBBLES.map((b, i) => <Bubble key={b.icon} {...b} index={i} active={active} reduce={reduce} />)}
              <Animated.View style={[styles.logoCard, logoStyle]}>
                <Image source={require('../../assets/images/logo.png')} style={styles.logo} />
              </Animated.View>
            </View>
          </View>

          <Animated.Text style={[styles.brand, compact && styles.brandCompact, titleStyle]} accessibilityRole="header">
            Fest<Text style={{ color: LoginTheme.violet }}>angan</Text>
          </Animated.Text>

          <Animated.View style={[styles.ticket, cardStyle]}>
            <View style={[styles.ticketTop, compact && styles.ticketTopCompact]}>
              <Text style={[styles.heading, compact && styles.headingCompact]} accessibilityRole="header">{heading}</Text>
            </View>

            <View style={[styles.tear, compact && styles.tearCompact]}>
              <View style={[styles.notch, { left: -13 }]} />
              <View style={styles.dash} />
              <View style={[styles.notch, { right: -13 }]} />
            </View>

            <View style={[styles.ticketBody, compact && styles.ticketBodyCompact]}>{children}</View>
          </Animated.View>

          {footer ? <Animated.View style={[styles.footer, footStyle]}>{footer}</Animated.View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: LoginTheme.canvas },
  blob: { position: 'absolute', borderRadius: 999, opacity: 0.7 },
  scroll: { flexGrow: 1, paddingHorizontal: 18 },

  stage: { height: 182, alignItems: 'center', justifyContent: 'center' },
  // Compact: a 130-tall slot showing the 182-tall stage scaled to 72 %.
  stageCompact: { height: 130 },
  stageScaled: { position: 'absolute', top: -26, left: 0, right: 0, transform: [{ scale: 0.72 }] },
  brandCompact: { fontSize: 26, marginTop: 0, marginBottom: 12 },
  bubble: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  logoCard: {
    padding: 8,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
    shadowColor: '#7C3AED',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  logo: { width: 88, height: 88, borderRadius: 24 },

  brand: {
    textAlign: 'center',
    fontSize: 32,
    fontWeight: '900',
    color: LoginTheme.ink,
    letterSpacing: -0.5,
    marginTop: 4,
    marginBottom: 18,
  },

  ticket: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    shadowColor: '#7C3AED',
    shadowOpacity: 0.12,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  ticketTop: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 12 },
  ticketTopCompact: { paddingTop: 16, paddingBottom: 6 },
  headingCompact: { fontSize: 22 },
  tearCompact: { height: 20 },
  ticketBodyCompact: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 18 },
  heading: { fontSize: 26, fontWeight: '800', color: LoginTheme.ink, letterSpacing: -0.4, textAlign: 'center' },

  tear: { height: 26, justifyContent: 'center' },
  notch: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: LoginTheme.canvas },
  dash: {
    marginHorizontal: 20,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#E7E2F3',
  },
  ticketBody: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 22 },

  footer: { marginTop: 22, alignItems: 'center' },
});
