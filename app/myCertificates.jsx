// My Certificates — every user sees only their own certificates
// (enforced by Firestore rules). Tap one to view it; download it as a PDF or share it.
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, DeepGradient, Radius, Shadow } from '../constants/brand';
import { certificateMeta, formatDate, toDate } from '../constants/rewards';
import { useAuth } from '../context/Authcontext';
import { db } from '../firebaseConfig';
import { downloadCertificatePdf, openSavedPdf, shareCertificatePdf } from '../lib/certificatePdf';
import CertificateTemplateView from '../components/CertificateTemplateView';
import { loadTemplate, valuesForCertificate } from '../lib/certificateTemplates';
import { appAlert } from '../lib/dialog';

// On-screen certificate preview (mirrors the PDF design).
function CertificatePreview({ cert }) {
  const m = certificateMeta(cert);
  return (
    <View style={styles.certOuter}>
      <View style={styles.certInner}>
        <Text style={styles.certBrand}>HECKFEST</Text>
        <Text style={styles.certMedal}>{m.medal}</Text>
        <Text style={styles.certTitle}>{m.title}</Text>
        <Text style={styles.certSmall}>PRESENTED TO</Text>
        <Text style={styles.certName}>{cert.recipientName}</Text>
        <Text style={styles.certText}>{cert.position ? `for securing ${m.label} in` : 'for successfully participating in'}</Text>
        <Text style={styles.certEvent}>{cert.eventName}</Text>
        {cert.teamName ? <Text style={styles.certText}>with team {cert.teamName}</Text> : null}
        <View style={[styles.certPill, { backgroundColor: m.bg }]}>
          <Text style={[styles.certPillText, { color: m.color }]}>{cert.position ? m.label.toUpperCase() : 'PARTICIPANT'} · {cert.points || 0} PTS</Text>
        </View>
        <Text style={styles.certFoot}>Issued {formatDate(cert.issuedAt || cert.eventEndDate)}{cert.issuedByName ? ` by ${cert.issuedByName}` : ''}</Text>
        <Text style={styles.certId}>ID: {cert.id}</Text>
      </View>
    </View>
  );
}

// Shows the event's custom design (if it has one) with this person's details,
// otherwise the built-in design.
function CertificateViewer({ cert }) {
  const { width } = useWindowDimensions();
  const [state, setState] = useState({ id: null, template: null, failed: false });

  useEffect(() => {
    if (!cert.templateId) return undefined;
    let alive = true;
    loadTemplate(cert.templateId)
      .then((t) => alive && setState({ id: cert.id, template: t, failed: false }))
      .catch((e) => {
        console.warn('Certificate design unavailable:', e?.message || e);
        if (alive) setState({ id: cert.id, template: null, failed: true });
      });
    return () => { alive = false; };
  }, [cert.id, cert.templateId]);

  if (!cert.templateId || (state.id === cert.id && state.failed)) return <CertificatePreview cert={cert} />;
  if (state.id !== cert.id || !state.template) {
    return <View style={styles.viewerLoading}><ActivityIndicator color="#fff" /><Text style={styles.viewerLoadingText}>Loading certificate…</Text></View>;
  }
  const w = Math.min(width - 32, 640);
  return (
    <View style={styles.customWrap}>
      <CertificateTemplateView template={state.template} values={valuesForCertificate(cert, state.template.fields)} width={w} />
    </View>
  );
}

export default function MyCertificatesScreen() {
  const { user } = useAuth();
  const [certificates, setCertificates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  // 'download' | 'share' while a PDF is being made
  const [busy, setBusy] = useState(null);
  const sharing = !!busy;

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'certificates'), where('userId', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      rows.sort((a, b) => (toDate(b.issuedAt)?.getTime() || Date.now()) - (toDate(a.issuedAt)?.getTime() || Date.now()));
      setCertificates(rows);
      setLoading(false);
    }, (e) => { console.error('Certificates error:', e); setLoading(false); });
    return () => unsub();
  }, [user]);

  const pdfFailed = (e) => appAlert(
    'Could not create PDF',
    'Please try again in a moment.' + (e?.message ? `\n\n${e.message}` : ''),
    undefined,
    { type: 'error' },
  );

  const handleDownload = async (cert) => {
    setBusy('download');
    try {
      const res = await downloadCertificatePdf(cert);
      if (res.saved && res.file) {
        appAlert(
          'Certificate saved',
          `${res.fileName}\nsaved in ${res.folder ? `"${res.folder}"` : 'the folder you chose'}.`,
          [
            { text: 'OK', style: 'cancel' },
            { text: 'Open', onPress: () => openSavedPdf(res.file).catch(() => appAlert('No PDF viewer', 'The file is saved. Open it from your Files app.', undefined, { type: 'info' })) },
          ],
          { type: 'success' },
        );
      }
    } catch (e) {
      pdfFailed(e);
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async (cert) => {
    setBusy('share');
    try {
      await shareCertificatePdf(cert);
    } catch (e) {
      pdfFailed(e);
    } finally {
      setBusy(null);
    }
  };

  if (loading && user) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={Brand.primary} /></View>;
  }

  const wins = certificates.filter((c) => c.position).length;
  const points = certificates.reduce((s, c) => s + (c.points || 0), 0);

  const renderItem = ({ item }) => {
    const m = certificateMeta(item);
    return (
      <TouchableOpacity style={styles.card} onPress={() => setSelected(item)} activeOpacity={0.85}>
        <View style={[styles.medalBox, { backgroundColor: m.bg }]}>
          <Text style={{ fontSize: 26 }}>{m.medal}</Text>
        </View>
        <View style={{ flex: 1, marginLeft: 14 }}>
          <Text style={[styles.kind, { color: m.color }]}>{item.position ? m.label.toUpperCase() : 'PARTICIPATION'}</Text>
          <Text style={styles.eventName} numberOfLines={1}>{item.eventName}</Text>
          <Text style={styles.date}>Issued {formatDate(item.issuedAt || item.eventEndDate)} · +{item.points || 0} pts</Text>
        </View>
        <TouchableOpacity style={styles.shareBtn} onPress={() => handleDownload(item)} disabled={sharing}>
          {busy === 'download' && !selected ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="download-outline" size={19} color={Brand.primary} />}
        </TouchableOpacity>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={certificates}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        ListHeaderComponent={certificates.length ? (
          <LinearGradient colors={DeepGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.summary}>
            {[[certificates.length, 'Certificates'], [wins, 'Podium finishes'], [points, 'Points earned']].map(([v, l]) => (
              <View key={l} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={styles.summaryNum}>{v}</Text>
                <Text style={styles.summaryLabel}>{l}</Text>
              </View>
            ))}
          </LinearGradient>
        ) : null}
        ListEmptyComponent={
          <View style={styles.centered}>
            <View style={styles.emptyIcon}><Ionicons name="ribbon-outline" size={34} color={Brand.primary} /></View>
            <Text style={styles.emptyTitle}>No certificates yet</Text>
            <Text style={styles.emptyText}>Join events — once an event ends and results are published, your participation or winner certificate appears here.</Text>
          </View>
        }
      />

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.backdrop} onPress={() => setSelected(null)}>
          <Pressable onPress={() => {}} style={{ width: '100%' }}>
            <ScrollView contentContainerStyle={{ paddingVertical: 20 }}>
              {selected && <CertificateViewer cert={selected} />}
              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: Brand.surface }]} onPress={() => setSelected(null)}>
                  <Text style={[styles.modalBtnText, { color: Brand.text }]}>Close</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalBtn, { backgroundColor: Brand.primarySoft }]} onPress={() => handleShare(selected)} disabled={sharing}>
                  {busy === 'share' ? <ActivityIndicator color={Brand.primary} /> : (
                    <>
                      <Ionicons name="share-social-outline" size={18} color={Brand.primary} />
                      <Text style={[styles.modalBtnText, { color: Brand.primary, marginLeft: 6 }]}>Share</Text>
                    </>
                  )}
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalBtn, styles.modalBtnWide, { backgroundColor: Brand.primary }]} onPress={() => handleDownload(selected)} disabled={sharing}>
                  {busy === 'download' ? <ActivityIndicator color="#fff" /> : (
                    <>
                      <Ionicons name="download-outline" size={18} color="#fff" />
                      <Text style={[styles.modalBtnText, { color: '#fff', marginLeft: 6 }]}>Download PDF</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.canvas },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: Brand.canvas },
  summary: { flexDirection: 'row', borderRadius: Radius.xl, paddingVertical: 18, marginBottom: 16 },
  summaryNum: { color: '#fff', fontSize: 24, fontWeight: '800' },
  summaryLabel: { color: Brand.heroTextMuted, fontSize: 12, marginTop: 2, fontWeight: '600' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: Brand.border, ...Shadow.sm },
  medalBox: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  kind: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  eventName: { fontSize: 16, fontWeight: '700', color: Brand.text, marginTop: 2 },
  date: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 3 },
  shareBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: Brand.text, marginTop: 16 },
  emptyText: { fontSize: 14.5, color: Brand.textMuted, marginTop: 6, textAlign: 'center', lineHeight: 21 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.75)', justifyContent: 'center', paddingHorizontal: 16 },
  certOuter: { backgroundColor: '#fff', borderRadius: 8, borderWidth: 3, borderColor: Brand.hero, padding: 6 },
  certInner: { borderWidth: 1, borderColor: Brand.primaryBorder, alignItems: 'center', paddingVertical: 22, paddingHorizontal: 16 },
  certBrand: { fontSize: 11, fontWeight: '800', letterSpacing: 6, color: Brand.primary },
  certMedal: { fontSize: 42, marginTop: 10 },
  certTitle: { fontSize: 21, color: Brand.hero, marginTop: 6, textAlign: 'center', fontFamily: 'serif' },
  certSmall: { fontSize: 10, letterSpacing: 2, color: Brand.textSubtle, marginTop: 12, fontWeight: '700' },
  certName: { fontSize: 24, fontStyle: 'italic', color: Brand.text, marginTop: 6, paddingHorizontal: 16, paddingBottom: 4, borderBottomWidth: 2, borderBottomColor: Brand.accent, textAlign: 'center', fontFamily: 'serif' },
  certText: { fontSize: 13.5, color: Brand.textMuted, marginTop: 10, textAlign: 'center' },
  certEvent: { fontSize: 18, fontWeight: '800', color: Brand.primary, marginTop: 4, textAlign: 'center' },
  certPill: { marginTop: 14, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  certPillText: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  certFoot: { fontSize: 12, color: Brand.textSubtle, marginTop: 16 },
  certId: { fontSize: 9, color: Brand.placeholder, marginTop: 4, fontFamily: 'monospace' },
  viewerLoading: { height: 220, alignItems: 'center', justifyContent: 'center' },
  viewerLoadingText: { color: '#fff', marginTop: 10, opacity: 0.85 },
  customWrap: { alignSelf: 'center', borderRadius: 6, overflow: 'hidden', backgroundColor: '#fff' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: Radius.md },
  modalBtnWide: { flex: 1.5 },
  modalBtnText: { fontWeight: '700', fontSize: 15 },
});
