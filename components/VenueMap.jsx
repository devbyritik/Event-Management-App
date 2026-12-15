// Small, non-interactive map with the venue pin (event page + create form preview).
// Tapping it calls onPress (e.g. open the phone's maps app). Shows a loading state, a
// "Map unavailable" state with Retry when offline, and rebuilds itself if the WebView crashes.
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Brand, Radius } from '../constants/brand';
import { formatCoords, mapHtml, mapSource } from '../lib/places';

export default function VenueMap({ geo, height = 160, onPress, style }) {
  const { lat, lng } = geo;
  const html = useMemo(() => mapHtml({ lat, lng, zoom: 16, mode: 'preview' }), [lat, lng]);
  const webRef = useRef(null);
  const [status, setStatus] = useState({ key: 0, value: 'loading', for: `${lat},${lng}` });
  const current = status.for === `${lat},${lng}` ? status.value : 'loading';

  const onMessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (msg.type === 'tiles' || msg.type === 'online') setStatus((s) => ({ ...s, value: 'ok', for: `${lat},${lng}` }));
    else if (msg.type === 'offline') setStatus((s) => ({ ...s, value: 'offline', for: `${lat},${lng}` }));
  };
  const rebuild = () => setStatus((s) => ({ key: s.key + 1, value: 'loading', for: `${lat},${lng}` }));

  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.wrap, { height }, style]}>
      {Platform.OS === 'web' ? (
        <View style={styles.center}>
          <Ionicons name="map" size={26} color={Brand.primary} />
          <Text style={styles.note}>{formatCoords(lat, lng)}</Text>
        </View>
      ) : (
        // pointerEvents none: the page keeps scrolling over the map; taps go to onPress.
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <WebView
            key={status.key}
            ref={webRef}
            source={mapSource(html)}
            originWhitelist={['*']}
            javaScriptEnabled
            cacheEnabled
            scrollEnabled={false}
            setSupportMultipleWindows={false}
            onMessage={onMessage}
            onError={() => setStatus((s) => ({ ...s, value: 'offline', for: `${lat},${lng}` }))}
            onRenderProcessGone={rebuild}
            onContentProcessDidTerminate={rebuild}
            style={styles.map}
            containerStyle={styles.map}
          />
        </View>
      )}

      {Platform.OS !== 'web' && current === 'loading' ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={Brand.primary} />
        </View>
      ) : null}

      {Platform.OS !== 'web' && current === 'offline' ? (
        <View style={styles.overlay}>
          <Ionicons name="cloud-offline-outline" size={22} color={Brand.textSubtle} />
          <Text style={styles.note}>Map unavailable offline</Text>
          <TouchableOpacity style={styles.retry} onPress={rebuild} hitSlop={8}>
            <Ionicons name="refresh" size={14} color={Brand.primary} />
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {onPress && current === 'ok' ? (
        <View style={styles.badge} pointerEvents="none">
          <Ionicons name="expand-outline" size={13} color={Brand.text} />
          <Text style={styles.badgeText}>Open map</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: Radius.md, overflow: 'hidden', backgroundColor: '#E9EEF6', borderWidth: 1, borderColor: Brand.border },
  map: { flex: 1, backgroundColor: '#E9EEF6' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(233,238,246,0.9)' },
  note: { marginTop: 6, color: Brand.textMuted, fontWeight: '600', fontSize: 13 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill, backgroundColor: Brand.surface },
  retryText: { color: Brand.primary, fontWeight: '700', fontSize: 13 },
  badge: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: Radius.pill },
  badgeText: { fontSize: 11.5, fontWeight: '700', color: Brand.text },
});
