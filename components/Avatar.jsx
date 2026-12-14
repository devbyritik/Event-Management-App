// Round avatar with the person's initials, colour picked from their id (stable per person).
import { StyleSheet, Text, View } from 'react-native';

const COLORS = ['#4F46E5', '#0EA5E9', '#16A34A', '#F97316', '#DB2777', '#7C3AED', '#0D9488', '#CA8A04'];

const colorFor = (key) => {
  let h = 0;
  for (const c of String(key || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
};

export const initialsOf = (name) => {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

export default function Avatar({ name, id, size = 44, style }) {
  return (
    <View style={[styles.base, { width: size, height: size, borderRadius: size / 2, backgroundColor: colorFor(id || name) }, style]}>
      <Text style={[styles.text, { fontSize: size * 0.38 }]}>{initialsOf(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  text: { color: '#fff', fontWeight: '800' },
});
