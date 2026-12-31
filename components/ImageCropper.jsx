// The picture editor: opens after a profile picture or a logo is chosen (lib/imageCrop.js).
//   move      drag the picture
//   zoom      pinch, the slider, or the mouse wheel on the website
//   crop      profile picture: a circle · logo: ready shapes, or drag the corners
//   and       rotate, mirror, start again, choose another picture
// Phones: a full screen. Website: a window over the page (web/ImageCropper.jsx).
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import Svg, { Path } from 'react-native-svg';
import { Brand, Radius } from '../constants/brand';
import { mirror, pan, refit, resizeStage, rotate, setFrame, setZoomLevel, startView, withShape, zoomBy, zoomLevel } from '../lib/cropMath';
import { KINDS, pickPicture, preparePicture, savePicture, subscribeCrop } from '../lib/imageCrop';

const isWeb = Platform.OS === 'web';

const SHAPES = [
  { value: 'original', label: 'Original', ratio: null },
  { value: 'square', label: 'Square', ratio: 1 },
  { value: 'wide', label: 'Wide', ratio: 2 },
  { value: 'free', label: 'Free' },
];
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const HANDLE = 44;

// ---------- the picture, the frame and the touches ----------
function Stage({ pic, view, setView, round, onFree, onSize }) {
  const box = useRef(null);
  const origin = useRef({ x: 0, y: 0 }); // the stage's centre on the screen
  const last = useRef(null); // the previous touch: { n, x, y, gap }
  const corner = useRef(null); // the corner drag: where it started

  const read = (e) => {
    const t = e.nativeEvent.touches?.length ? e.nativeEvent.touches : [e.nativeEvent];
    const a = t[0];
    const b = t[1];
    return b
      ? { n: 2, x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2, gap: Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)) }
      : { n: 1, x: a.pageX, y: a.pageY, gap: 1 };
  };
  const begin = (e) => {
    last.current = read(e);
    box.current?.measure((x, y, w, h, px, py) => { origin.current = { x: px + w / 2, y: py + h / 2 }; });
  };
  const move = (e) => {
    const now = read(e);
    const before = last.current;
    last.current = now;
    if (!before || before.n !== now.n) return; // a finger was added or lifted
    const dx = now.x - before.x;
    const dy = now.y - before.y;
    const factor = now.gap / before.gap;
    const px = now.x - origin.current.x;
    const py = now.y - origin.current.y;
    setView((v) => {
      const moved = pan(pic, v, dx, dy);
      return factor === 1 ? moved : zoomBy(pic, moved, factor, px, py);
    });
  };

  const beginCorner = (e) => { const t = read(e); corner.current = { x: t.x, y: t.y, fw: view.fw, fh: view.fh }; onFree(); };
  const moveCorner = (e, sx, sy) => {
    const from = corner.current;
    if (!from) return;
    const t = read(e);
    const fw = from.fw + 2 * sx * (t.x - from.x);
    const fh = from.fh + 2 * sy * (t.y - from.y);
    setView((v) => setFrame(pic, v, fw, fh));
  };
  // Let go: the chosen part grows to fill the stage, so the next change is easy to see.
  const endCorner = () => { corner.current = null; setView((v) => refit(v)); };

  const wheel = isWeb ? {
    onWheel: (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const { deltaY, clientX, clientY } = e;
      setView((v) => zoomBy(pic, v, Math.exp(-Math.max(-60, Math.min(60, deltaY)) * 0.004), clientX - r.left - r.width / 2, clientY - r.top - r.height / 2));
    },
  } : null;

  let content = null;
  if (view) {
    const { W, H, fw, fh } = view;
    const l = (W - fw) / 2;
    const t = (H - fh) / 2;
    const r = fw / 2;
    const rect = `M${l} ${t}h${fw}v${fh}h${-fw}z`;
    const hole = round ? `M${l} ${H / 2}a${r} ${r} 0 1 0 ${fw} 0a${r} ${r} 0 1 0 ${-fw} 0z` : rect;
    const thirds = round ? '' : `M${l + fw / 3} ${t}v${fh}M${l + (fw * 2) / 3} ${t}v${fh}M${l} ${t + fh / 3}h${fw}M${l} ${t + (fh * 2) / 3}h${fw}`;
    // Laid out at the size that fits, then scaled, so moving it stays smooth.
    const base = Math.min(W / pic.w, H / pic.h);
    content = (
      <>
        <Image
          source={{ uri: pic.uri }} resizeMode="stretch" resizeMethod="scale" fadeDuration={0} accessible={false}
          style={{
            position: 'absolute', width: pic.w * base, height: pic.h * base, left: (W - pic.w * base) / 2, top: (H - pic.h * base) / 2,
            transform: [{ translateX: view.x }, { translateY: view.y }, { scaleX: view.flip ? -1 : 1 }, { rotate: `${view.rot * 90}deg` }, { scale: view.s / base }],
          }}
        />
        <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Path d={`M0 0h${W}v${H}h${-W}z${hole}`} fill="#141030" fillOpacity={0.62} fillRule="evenodd" />
          {thirds ? <Path d={thirds} stroke="#fff" strokeOpacity={0.55} strokeWidth={1} fill="none" /> : null}
          <Path d={hole} stroke="#fff" strokeWidth={2} fill="none" />
        </Svg>
        {/* On top of the picture, so every touch is measured from the same place. */}
        <View
          style={[StyleSheet.absoluteFill, isWeb && { cursor: 'move', touchAction: 'none' }]} testID="crop-stage"
          onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
          onResponderGrant={begin} onResponderMove={move} onResponderRelease={() => { last.current = null; }} onResponderTerminate={() => { last.current = null; }}
          {...wheel}
        />
        {round ? null : CORNERS.map(([sx, sy]) => (
          <View
            key={`${sx}${sy}`} testID={`crop-corner-${sx}-${sy}`}
            style={[styles.handle, { left: W / 2 + (sx * fw) / 2 - HANDLE / 2, top: H / 2 + (sy * fh) / 2 - HANDLE / 2 }, isWeb && { cursor: sx === sy ? 'nwse-resize' : 'nesw-resize', touchAction: 'none' }]}
            onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
            onResponderGrant={beginCorner} onResponderMove={(e) => moveCorner(e, sx, sy)} onResponderRelease={endCorner} onResponderTerminate={endCorner}
          >
            <View style={styles.dot} pointerEvents="none" />
          </View>
        ))}
      </>
    );
  }
  return (
    <View ref={box} style={styles.stage} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; if (width > 0 && height > 0) onSize(width, height); }}>
      {content}
    </View>
  );
}

// ---------- phone: slider and buttons ----------
function Slider({ value, onChange }) {
  const [width, setWidth] = useState(0);
  const start = useRef(null);
  const usable = Math.max(1, width - 26);
  return (
    <View
      style={styles.slider} accessible accessibilityRole="adjustable" accessibilityLabel="Zoom" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(value + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const at = (e.nativeEvent.locationX - 13) / usable;
        start.current = { page: e.nativeEvent.pageX, at };
        onChange(at);
      }}
      onResponderMove={(e) => { if (start.current) onChange(start.current.at + (e.nativeEvent.pageX - start.current.page) / usable); }}
    >
      <View style={styles.track} pointerEvents="none"><View style={[styles.fill, { width: `${value * 100}%` }]} /></View>
      <View style={[styles.thumb, { left: value * usable }]} pointerEvents="none" />
    </View>
  );
}

function Tool({ icon, label, onPress, disabled, turn }) {
  return (
    <TouchableOpacity style={[styles.tool, disabled && styles.off]} onPress={onPress} disabled={disabled} accessibilityRole="button">
      <Ionicons name={icon} size={21} color={Brand.primary} style={turn ? { transform: [{ rotate: turn }] } : null} />
      <Text style={styles.toolText} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function PhoneCropper({ title, hint, stage, ready, error, shapes, shape, setShape, level, setLevel, turnIt, flipIt, reset, another, cancel, done, saving }) {
  const off = !ready || saving;
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={cancel} style={styles.iconBtn} disabled={saving} accessibilityRole="button" accessibilityLabel="Cancel">
          <Ionicons name="close" size={24} color={Brand.text} />
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
      </View>
      <View style={styles.stageWrap}>{stage}</View>
      <View style={styles.panel}>
        <Text style={[styles.hint, error && { color: Brand.error }]} accessibilityLiveRegion="polite">{error || hint}</Text>
        {shapes ? (
          <View style={styles.shapes}>
            {shapes.map((s) => (
              <TouchableOpacity key={s.value} style={[styles.shape, shape === s.value && styles.shapeOn]} onPress={() => setShape(s.value)} disabled={off} accessibilityRole="button" accessibilityState={{ selected: shape === s.value }}>
                <Text style={[styles.shapeText, shape === s.value && { color: Brand.onPrimary }]}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <View style={[styles.zoom, off && styles.off]} pointerEvents={off ? 'none' : 'auto'}>
          <Ionicons name="remove" size={20} color={Brand.textMuted} />
          <Slider value={level} onChange={setLevel} />
          <Ionicons name="add" size={20} color={Brand.textMuted} />
        </View>
        <View style={styles.tools}>
          <Tool icon="refresh" label="Rotate" onPress={turnIt} disabled={off} />
          <Tool icon="swap-horizontal" label="Flip" onPress={flipIt} disabled={off} />
          <Tool icon="arrow-undo" label="Reset" onPress={reset} disabled={off} />
          <Tool icon="images-outline" label="Another" onPress={another} disabled={saving} />
        </View>
        <TouchableOpacity style={[styles.done, off && styles.off]} onPress={done} disabled={off} accessibilityRole="button">
          {saving ? <ActivityIndicator color={Brand.onPrimary} /> : <Text style={styles.doneText}>Use this picture</Text>}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

// ---------- the editor ----------
function Editor({ request }) {
  const { kind, resolve } = request;
  const { title, ratio, round } = KINDS[kind];
  const [asset, setAsset] = useState(request.asset);
  const [pic, setPic] = useState(null);
  const [view, setView] = useState(null);
  const [size, setSize] = useState(null);
  const [shape, setShapeName] = useState('original');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Both the picture and the stage's size are needed before anything can be drawn.
  const begin = useCallback((p, s) => { if (p && s) setView(startView(p, s.W, s.H, ratio)); }, [ratio]);
  const sizeRef = useRef(null);

  useEffect(() => {
    let live = true;
    preparePicture(kind, asset).then((p) => {
      if (!live) return;
      setPic(p);
      begin(p, sizeRef.current);
    }, (e) => {
      console.warn('Could not open the picture:', e?.message);
      if (live) setError('This picture can’t be opened. Choose a JPG or PNG picture.');
    });
    return () => { live = false; };
  }, [kind, asset, begin]);

  const onSize = (W, H) => {
    if (size && Math.abs(size.W - W) < 1 && Math.abs(size.H - H) < 1) return;
    sizeRef.current = { W, H };
    setSize({ W, H });
    if (view) setView((v) => resizeStage(v, W, H));
    else begin(pic, { W, H });
  };

  const setShape = (name) => {
    setShapeName(name);
    const s = SHAPES.find((x) => x.value === name);
    if (name !== 'free') setView((v) => withShape(pic, v, s.ratio));
  };
  const another = async () => {
    try {
      const next = await pickPicture();
      if (!next) return;
      setError(''); setPic(null); setView(null); setShapeName('original'); setAsset(next);
    } catch {
      setError('Could not open your photos. Allow access to them and try again.');
    }
  };
  const done = async () => {
    if (!pic || !view || saving) return;
    setSaving(true);
    setError('');
    try {
      resolve(await savePicture(kind, pic, view));
    } catch (e) {
      console.warn('Could not crop the picture:', e?.message);
      setError('Could not save this crop. Please try again or choose another picture.');
      setSaving(false);
    }
  };

  const ready = !!pic && !!view;
  const props = {
    title, ready, error, saving, shape, setShape, another, done,
    hint: `Drag to move${isWeb ? '' : ', pinch to zoom'}. ${round ? 'The part inside the circle is shown.' : 'Pull a corner to crop.'}`,
    stage: (
      <>
        <Stage key={asset.uri} pic={pic} view={ready ? view : null} setView={setView} round={round} onFree={() => setShapeName('free')} onSize={onSize} />
        {ready || error ? null : <View style={styles.wait} pointerEvents="none"><ActivityIndicator color={Brand.primary} /></View>}
      </>
    ),
    shapes: round ? null : SHAPES,
    level: ready ? zoomLevel(pic, view) : 0,
    setLevel: (n) => setView((v) => setZoomLevel(pic, v, n)),
    turnIt: () => { setView((v) => rotate(pic, v)); if (shape === 'wide') setShapeName('free'); },
    flipIt: () => setView((v) => mirror(v)),
    reset: () => { setShapeName('original'); setView((v) => startView(pic, v.W, v.H, ratio)); },
    nudge: (dx, dy) => setView((v) => pan(pic, v, dx, dy)),
    cancel: () => { if (!saving) resolve(null); },
  };
  if (isWeb) {
    const ImageCropper = require('../web/ImageCropper').default;
    return <ImageCropper {...props} />;
  }
  return <PhoneCropper {...props} />;
}

export default function ImageCropHost() {
  const [request, setRequest] = useState(null);
  useEffect(() => subscribeCrop(setRequest), []);
  if (!request) return null;
  const editor = <Editor key={request.id} request={request} />;
  // iOS can't open a second Modal from here while a sheet is open (see DialogHost).
  if (Platform.OS === 'ios') return <FullWindowOverlay><View style={StyleSheet.absoluteFill}>{editor}</View></FullWindowOverlay>;
  return (
    <Modal visible animationType={isWeb ? 'fade' : 'slide'} transparent={isWeb} onRequestClose={() => request.resolve(null)} statusBarTranslucent>
      {editor}
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.canvas },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 17, fontWeight: '800', color: Brand.text, marginLeft: 4 },
  stageWrap: { flex: 1, minHeight: 160 },
  stage: { flex: 1, backgroundColor: '#E9E6F3', overflow: 'hidden' },
  wait: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  handle: { position: 'absolute', width: HANDLE, height: HANDLE, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', borderWidth: 3, borderColor: Brand.primary },
  panel: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 14, gap: 12 },
  hint: { fontSize: 13.5, color: Brand.textMuted, textAlign: 'center' },
  shapes: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  shape: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, backgroundColor: Brand.primarySoft },
  shapeOn: { backgroundColor: Brand.primary },
  shapeText: { fontSize: 13.5, fontWeight: '700', color: Brand.primary },
  zoom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  slider: { flex: 1, height: 44, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: Brand.borderStrong, marginHorizontal: 13, overflow: 'hidden' },
  fill: { height: 5, backgroundColor: Brand.primary },
  thumb: { position: 'absolute', width: 26, height: 26, borderRadius: 13, backgroundColor: Brand.primary, borderWidth: 3, borderColor: '#fff', elevation: 3, shadowColor: '#141030', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  tools: { flexDirection: 'row', justifyContent: 'space-between' },
  tool: { flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 },
  toolText: { fontSize: 12.5, fontWeight: '600', color: Brand.text },
  done: { height: 52, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.primary },
  doneText: { color: Brand.onPrimary, fontSize: 16, fontWeight: '700' },
  off: { opacity: 0.45 },
});
