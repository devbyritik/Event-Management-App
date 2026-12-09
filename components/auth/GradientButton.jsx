// Primary call-to-action button.
// Solid deep navy with cream text, a subtle press-scale and darken overlay.
// (File name kept so existing imports don't need to change; the "gradient"
// is historical — this is a flat color now.)
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Brand } from '../../constants/brand';

export default function GradientButton({ title, onPress, loading = false, disabled = false, style }) {
  const scale = useSharedValue(1);
  const pressed = useSharedValue(0);

  const containerStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: pressed.value * 0.18 }));

  const inactive = loading || disabled;

  return (
    <Animated.View style={[styles.shadow, inactive && { opacity: 0.55 }, style, containerStyle]}>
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
        style={styles.button}
        accessibilityRole="button"
        accessibilityState={{ disabled: inactive, busy: loading }}
      >
        <Animated.View style={[styles.overlay, overlayStyle]} pointerEvents="none" />
        {loading ? <ActivityIndicator color={Brand.heroText} /> : <Text style={styles.text}>{title}</Text>}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: 12,
    backgroundColor: Brand.primary,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  button: { height: 54, alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' },
  text: { color: Brand.heroText, fontSize: 15.5, fontWeight: '600', letterSpacing: 0.4 },
});
