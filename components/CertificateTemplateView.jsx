// Draws a certificate design with the participant's details on top.
// Used for previews (upload, Publish Results) and in My Certificates.
// The same layout maths is used for the PDF (lib/certificatePdf.js), so what you
// see is what you download.
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { FIELD_ORDER, fieldBox, fittedSize } from '../lib/certificateTemplates';

const fontFamily = (font) => {
  if (font === 'serif') return Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' });
  return Platform.select({ ios: 'Helvetica Neue', android: 'sans-serif', default: 'Helvetica, Arial, sans-serif' });
};

export default function CertificateTemplateView({ template, values, width }) {
  const W = width;
  const H = template.height && template.width ? (W * template.height) / template.width : W * 0.707;
  return (
    <View style={{ width: W, height: H, overflow: 'hidden', backgroundColor: '#fff' }}>
      <Image source={{ uri: template.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
      {FIELD_ORDER.map((key) => {
        const f = template.fields[key];
        if (!f?.enabled || !f.cover) return null;
        const c = f.cover;
        return <View key={`cover-${key}`} style={{ position: 'absolute', left: c.x * W, top: c.y * H, width: c.w * W, height: c.h * H, backgroundColor: c.color }} />;
      })}
      {FIELD_ORDER.map((key) => {
        const f = template.fields[key];
        if (!f || !f.enabled) return null;
        const text = values[key];
        if (!text) return null;
        const size = fittedSize(text, f, W);
        const lineH = size * 1.25;
        const box = fieldBox(f, W);
        return (
          <View
            key={key}
            pointerEvents="none"
            style={[
              styles.field,
              { left: box.left, width: box.width, top: f.y * H - lineH / 2, height: lineH },
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: size,
                lineHeight: lineH,
                color: f.color,
                textAlign: f.align,
                fontWeight: f.bold ? '700' : '400',
                fontStyle: f.italic ? 'italic' : 'normal',
                fontFamily: fontFamily(f.font),
              }}
            >
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { position: 'absolute', justifyContent: 'center' },
});
