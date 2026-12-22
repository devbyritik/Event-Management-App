// Primary call-to-action button: indigo gradient, soft colored shadow,
// subtle press-scale and darken overlay.
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Brand, BrandGradient, Radius } from '../../constants/brand';

export default function GradientButton({ title, onPress, loading = false, disabled = false, colors = BrandGradient, style }) {
  const scale = useSharedValue(1);
  const pressed = useSharedValue(0);

  const containerStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: pressed.value * 0.16 }));

  const inactive = loading || disabled;

  return (
    <Animated.View style={[styles.shadow, colors !== BrandGradient && { backgroundColor: colors[1], shadowColor: colors[1] }, inactive && { opacity: 0.6 }, style, containerStyle]}>
      <Pressable
        onPress={onPress}
        disabled={inactive}
        onPressIn={() => {
          scale.set(withTiming(0.985, { duration: 90, easing: Easing.out(Easing.quad) }));
          pressed.set(withTiming(1, { duration: 90 }));
        }}
        onPressOut={() => {
          scale.set(withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) }));
          pressed.set(withTiming(0, { duration: 160 }));
        }}
        style={styles.pressable}
        accessibilityRole="button"
        accessibilityState={{ disabled: inactive, busy: loading }}
      >
        <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.button}>
          <Animated.View style={[styles.overlay, overlayStyle]} pointerEvents="none" />
          {loading ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={styles.text}>{title}</Text>}
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: Radius.md,
    backgroundColor: Brand.primary,
    shadowColor: Brand.primary,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  pressable: { borderRadius: Radius.md, overflow: 'hidden' },
  button: { height: 54, alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' },
  text: { color: Brand.onPrimary, fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
});
