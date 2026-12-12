// Renders the app's dialogs (see lib/dialog.js). Mounted once in the root layout.
// iOS:     FullWindowOverlay, so it shows above native modal screens and sheets.
// Android: a transparent Modal (its own window, above everything).
// Web:     a fixed overlay.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { Brand, Radius } from '../constants/brand';
import { resolveDialog, subscribeDialogs } from '../lib/dialog';

const LOOK = {
  success: { icon: 'checkmark-circle', color: Brand.success, bg: Brand.successSoft },
  error: { icon: 'close-circle', color: Brand.error, bg: Brand.errorSoft },
  warning: { icon: 'alert-circle', color: Brand.warning, bg: Brand.warningSoft },
  info: { icon: 'information-circle', color: Brand.info, bg: Brand.infoSoft },
  confirm: { icon: 'help-circle', color: Brand.primary, bg: Brand.primarySoft },
  danger: { icon: 'warning', color: Brand.error, bg: Brand.errorSoft },
};

function DialogCard({ dialog }) {
  const look = LOOK[dialog.type] || LOOK.info;
  const [scale] = useState(() => new Animated.Value(0.92));
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 7, tension: 90 }),
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
    ]).start();
  }, [scale, opacity]);

  // Android back button = dismiss (when allowed).
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dialog.cancelable) resolveDialog(dialog.id, -1);
      return true;
    });
    return () => sub.remove();
  }, [dialog]);

  const stacked = dialog.buttons.length > 2;
  // Cancel button first (left), main action last (right).
  const ordered = dialog.buttons
    .map((b, i) => ({ ...b, index: i }))
    .sort((a, b) => (a.style === 'cancel' ? -1 : 0) - (b.style === 'cancel' ? -1 : 0));
  const buttons = stacked ? [...ordered].reverse() : ordered;

  return (
    <View style={styles.backdropWrap}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => dialog.cancelable && resolveDialog(dialog.id, -1)} />
      </Animated.View>
      <Animated.View style={[styles.card, { opacity, transform: [{ scale }] }]} accessibilityViewIsModal accessibilityRole="alert">
        <View style={[styles.iconWrap, { backgroundColor: look.bg }]}>
          <Ionicons name={look.icon} size={30} color={look.color} />
        </View>
        {!!dialog.title && <Text style={styles.title}>{dialog.title}</Text>}
        {!!dialog.message && (
          <ScrollView style={styles.messageScroll} contentContainerStyle={{ flexGrow: 0 }} bounces={false}>
            <Text style={styles.message}>{dialog.message}</Text>
          </ScrollView>
        )}
        <View style={[styles.buttons, stacked && styles.buttonsStacked]}>
          {buttons.map((b) => {
            const isCancel = b.style === 'cancel';
            const isDanger = b.style === 'destructive';
            const single = dialog.buttons.length === 1;
            const bg = isCancel ? Brand.surfaceAlt : isDanger ? Brand.error : single ? look.color : Brand.primary;
            return (
              <TouchableOpacity
                key={b.index}
                style={[styles.button, stacked ? styles.buttonFull : styles.buttonFlex, { backgroundColor: bg }]}
                onPress={() => resolveDialog(dialog.id, b.index)}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                <Text style={[styles.buttonText, { color: isCancel ? Brand.text : Brand.onPrimary }]} numberOfLines={1}>{b.text}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

export default function DialogHost() {
  const [dialog, setDialog] = useState(null);
  useEffect(() => subscribeDialogs(setDialog), []);
  if (!dialog) return null;

  const card = <DialogCard key={dialog.id} dialog={dialog} />;
  if (Platform.OS === 'ios') return <FullWindowOverlay>{card}</FullWindowOverlay>;
  if (Platform.OS === 'android') {
    return (
      <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => dialog.cancelable && resolveDialog(dialog.id, -1)}>
        {card}
      </Modal>
    );
  }
  return <View style={styles.webLayer}>{card}</View>;
}

const styles = StyleSheet.create({
  webLayer: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999 },
  backdropWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  backdrop: { backgroundColor: 'rgba(15,23,42,0.55)' },
  card: {
    width: '100%', maxWidth: 380, backgroundColor: Brand.surface, borderRadius: Radius.xl,
    paddingTop: 24, paddingHorizontal: 20, paddingBottom: 18, alignItems: 'center',
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.25, shadowRadius: 30, elevation: 12,
  },
  iconWrap: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  title: { fontSize: 18, fontWeight: '800', color: Brand.text, textAlign: 'center', letterSpacing: -0.2 },
  messageScroll: { maxHeight: 260, marginTop: 8, alignSelf: 'stretch' },
  message: { fontSize: 14.5, color: Brand.textMuted, textAlign: 'center', lineHeight: 21 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' },
  buttonsStacked: { flexDirection: 'column' },
  button: { height: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonFlex: { flex: 1 },
  buttonFull: { alignSelf: 'stretch' },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
