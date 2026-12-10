import { Ionicons } from '@expo/vector-icons';
import { Link, Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Oops!' }} />
      <View style={styles.container}>
        <View style={styles.icon}>
          <Ionicons name="compass-outline" size={36} color={Brand.primary} />
        </View>
        <Text style={styles.title}>This screen does not exist.</Text>
        <Link href="/" style={styles.link}>
          <Text style={styles.linkText}>Go to home screen!</Text>
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: Brand.canvas,
  },
  icon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: Brand.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '800', color: Brand.text, textAlign: 'center' },
  link: {
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: Radius.md,
    backgroundColor: Brand.primary,
    overflow: 'hidden',
  },
  linkText: { color: Brand.onPrimary, fontWeight: '700', fontSize: 15 },
});
