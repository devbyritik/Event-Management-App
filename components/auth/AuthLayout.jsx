import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '../../constants/brand';

// Shared shell for Login / Sign-up.
// A solid deep-navy hero at the top with a single subtle lighter wash,
// then a warm-cream panel with the form.
//
// Deliberately NO entering animations on inner elements. On Android, nested
// Reanimated layout animations with dynamic paddings were causing TextInputs
// to lose IME focus right after being tapped (keyboard appeared and then
// instantly dismissed). A professional auth screen should also appear
// instantly rather than slide in piece by piece — the user has already paid
// the cost of navigation; a second flourish reads as noise.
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
          <View style={[styles.hero, { paddingTop: insets.top + (compact ? 18 : 28), paddingBottom: compact ? 30 : 38 }]}>
            {/* Static subtle wash — static, memoisable, cannot interfere with the keyboard. */}
            <View style={styles.heroWash} pointerEvents="none" />
            <Image
              source={require('../../assets/images/logo.png')}
              style={{ width: logoSize, height: logoSize, borderRadius: logoSize * 0.24 }}
            />
            <Text style={[styles.brand, compact && { fontSize: 22, marginTop: 14 }]}>HECKFEST</Text>
            <Text style={styles.tagline}>DISCOVER · COMPETE · CELEBRATE</Text>
          </View>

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
    backgroundColor: Brand.hero,
    overflow: 'hidden',
  },
  heroWash: {
    position: 'absolute',
    top: -160,
    left: -80,
    width: 380,
    height: 380,
    borderRadius: 190,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 32,
    marginTop: -16,
  },
  heading: { fontSize: 24, fontWeight: '800', color: Brand.text, letterSpacing: -0.3 },
  subheading: { fontSize: 14, color: Brand.textMuted, marginTop: 8, marginBottom: 24, lineHeight: 20 },
});
