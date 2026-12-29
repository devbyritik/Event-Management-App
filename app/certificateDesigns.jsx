// app/certificateDesigns.jsx — the organisation's library of reusable certificate designs.
// Heads, Organisation Admins and System Admins can add designs here once and use them
// when publishing results for any event.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Image, StyleSheet, Text, TouchableOpacity, View, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../constants/brand';
import { formatDate } from '../constants/rewards';
import { useAuth } from '../context/Authcontext';
import { canEditTemplate, canManageDesigns, useTemplates } from '../lib/certificateTemplates';

export default function CertificateDesignsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { items, loading, error } = useTemplates(user);

  // Website: same data and actions, drawn for wide screens (see web/).
  if (Platform.OS === 'web') {
    const CertificateDesignsWeb = require('../web/CertificateDesigns').default;
    return <CertificateDesignsWeb user={user} allowed={canManageDesigns(user)} items={items} loading={loading} error={error} />;
  }

  if (!canManageDesigns(user)) {
    return (
      <View style={styles.centered}>
        <Ionicons name="lock-closed-outline" size={34} color={Brand.textSubtle} />
        <Text style={styles.emptyText}>Only Heads and Admins of an organisation can manage certificate designs.</Text>
      </View>
    );
  }

  const renderItem = ({ item }) => {
    const editable = canEditTemplate(user, item);
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.85}
        onPress={() => router.push({ pathname: '/certificateDesigner', params: { id: item.id } })}
      >
        <View style={[styles.thumbWrap, { aspectRatio: item.width && item.height ? item.width / item.height : 1.414 }]}>
          {item.thumb ? <Image source={{ uri: item.thumb }} style={styles.thumb} resizeMode="cover" /> : null}
        </View>
        <View style={styles.cardBody}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
            <Text style={styles.meta} numberOfLines={1}>
              {item.ownerName || 'Staff'}{item.updatedAt ? ` · ${formatDate(item.updatedAt)}` : ''}
            </Text>
          </View>
          {editable ? (
            <View style={styles.editPill}><Ionicons name="eye-outline" size={14} color={Brand.primary} /><Text style={styles.editText}>View</Text></View>
          ) : (
            <View style={styles.viewPill}><Text style={styles.viewText}>Shared</Text></View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.list, !items.length && { flexGrow: 1 }]}
          ListHeaderComponent={items.length ? (
            <Text style={styles.intro}>
              Designs here can be reused for any event{user?.orgName ? ` of ${user.orgName}` : ''}. Choose them on the Publish Results screen.
            </Text>
          ) : null}
          ListEmptyComponent={(
            <View style={styles.centered}>
              <View style={styles.emptyIcon}><Ionicons name="ribbon-outline" size={32} color={Brand.primary} /></View>
              <Text style={styles.emptyTitle}>{error ? 'Could not load designs' : 'No certificate designs yet'}</Text>
              <Text style={styles.emptyText}>
                {error
                  ? 'Check your connection, and make sure the latest Firestore rules are published.'
                  : 'Upload your certificate as a PNG or JPG. The app reads it and works out where the name, team, position and date go.'}
              </Text>
            </View>
          )}
        />
      )}
      <TouchableOpacity style={styles.fab} onPress={() => router.push('/certificateDesigner')} activeOpacity={0.85}>
        <Ionicons name="add" size={22} color={Brand.onPrimary} />
        <Text style={styles.fabText}>New design</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { padding: 16, paddingBottom: 100 },
  intro: { fontSize: 13.5, color: Brand.textMuted, marginBottom: 12, lineHeight: 19 },
  card: { backgroundColor: Brand.surface, borderRadius: Radius.lg, marginBottom: 14, borderWidth: 1, borderColor: Brand.border, overflow: 'hidden', ...Shadow.sm },
  thumbWrap: { width: '100%', backgroundColor: Brand.surfaceAlt },
  thumb: { width: '100%', height: '100%' },
  cardBody: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  name: { fontSize: 15.5, fontWeight: '800', color: Brand.text },
  meta: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 2 },
  editPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill, backgroundColor: Brand.primarySoft },
  editText: { color: Brand.primary, fontWeight: '700', fontSize: 12.5 },
  viewPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill, backgroundColor: Brand.surfaceAlt },
  viewText: { color: Brand.textSubtle, fontWeight: '700', fontSize: 12.5 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginTop: 14 },
  emptyText: { fontSize: 14, color: Brand.textMuted, marginTop: 6, textAlign: 'center', lineHeight: 20 },
  fab: { position: 'absolute', right: 20, bottom: 28, flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.primary, paddingHorizontal: 18, height: 50, borderRadius: 25, ...Shadow.lg },
  fabText: { color: Brand.onPrimary, fontWeight: '800', fontSize: 15, marginLeft: 6 },
});
