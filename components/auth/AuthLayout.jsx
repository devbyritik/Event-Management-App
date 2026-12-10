import { LinearGradient } from 'expo-linear-gradient';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand, DeepGradient } from '../../constants/brand';

// Shared shell for Login / Sign-up.
// A deep-indigo gradient hero with two soft static glows, then a light sheet
// with the form.
//
// Deliberately NO entering animations on inner elements. On Android, nested
// Reanimated layout animations with dynamic paddings were causing TextInputs
// to lose IME focus right after being tapped (keyboard appeared and then
// instantly dismissed).
export default function AuthLayout({ heading, subheading, compact = false, children }) {
  const insets = useSafeAreaInsets();
  const logoSize = compact ? 56 : 68;

  return (
    <View style={styles.root}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <LinearGradient
            colors={DeepGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.hero, { paddingTop: insets.top + (compact ? 18 : 30), paddingBottom: compact ? 36 : 46 }]}
          >
            {/* Static soft glows — cannot interfere with the keyboard. */}
            <View style={styles.glowIndigo} pointerEvents="none" />
            <View style={styles.glowOrange} pointerEvents="none" />
            <View style={styles.logoRing}>
              <Image
                source={require('../../assets/images/logo.png')}
                style={{ width: logoSize, height: logoSize, borderRadius: logoSize * 0.24 }}
              />
            </View>
            <Text style={[styles.brand, compact && { fontSize: 22, marginTop: 14 }]}>HECKFEST</Text>
            <Text style={styles.tagline}>DISCOVER · COMPETE · CELEBRATE</Text>
          </LinearGradient>

          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <Text style={styles.heading}>{heading}</Text>
            {subheading ? <Text style={styles.subheading}>{subheading}</Text> : null}
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Brand.hero },
  hero: {
    alignItems: 'center',
    paddingHorizontal: 24,
    overflow: 'hidden',
  },
  glowIndigo: {
    position: 'absolute',
    top: -140,
    left: -90,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(129, 140, 248, 0.18)',
  },
  glowOrange: {
    position: 'absolute',
    bottom: -120,
    right: -80,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
  },
  logoRing: {
    padding: 6,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  brand: {
    color: Brand.heroText,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 18,
    letterSpacing: 6,
  },
  tagline: {
    color: Brand.heroTextMuted,
    fontSize: 10.5,
    marginTop: 8,
    letterSpacing: 2.4,
    fontWeight: '600',
  },
  sheet: {
    flexGrow: 1,
    backgroundColor: Brand.canvas,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 32,
    marginTop: -22,
  },
  heading: { fontSize: 26, fontWeight: '800', color: Brand.text, letterSpacing: -0.4 },
  subheading: { fontSize: 14.5, color: Brand.textMuted, marginTop: 8, marginBottom: 26, lineHeight: 21 },
});
