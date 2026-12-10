import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { roleMeta } from '../constants/roles';

export default function RoleBadge({ role, style, onDark = false }) {
  const m = roleMeta(role);
  return (
    <View style={[styles.badge, { backgroundColor: onDark ? 'rgba(255,255,255,0.16)' : m.bg }, style]}>
      <Ionicons name={m.icon} size={11} color={onDark ? '#FFFFFF' : m.color} />
      <Text style={[styles.text, { color: onDark ? '#FFFFFF' : m.color }]}>{m.short}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  text: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, marginLeft: 4 },
});
