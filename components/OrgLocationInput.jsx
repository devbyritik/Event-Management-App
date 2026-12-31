// An organisation's location: pick it, change it or remove it (new organisation and its page).
// value: { lat, lng, address } or null.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Brand, Radius } from '../constants/brand';
import { toGeo } from '../lib/places';
import LocationPicker from './LocationPicker';
import VenueMap from './VenueMap';

export default function OrgLocationInput({ value, onChange, disabled, mapHeight = 130 }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      {value ? (
        <>
          <VenueMap geo={value} height={mapHeight} onPress={disabled ? undefined : () => setOpen(true)} />
          <Text style={styles.address}>{value.address}</Text>
          <View style={styles.row}>
            <TouchableOpacity style={styles.btn} onPress={() => setOpen(true)} disabled={disabled} accessibilityRole="button">
              <Ionicons name="create-outline" size={15} color={Brand.primary} />
              <Text style={styles.text}>Change location</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, { backgroundColor: Brand.errorBg }]} onPress={() => onChange(null)} disabled={disabled} accessibilityRole="button">
              <Ionicons name="trash-outline" size={15} color={Brand.error} />
              <Text style={[styles.text, { color: Brand.error }]}>Remove</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <TouchableOpacity style={[styles.btn, styles.add]} onPress={() => setOpen(true)} disabled={disabled} accessibilityRole="button">
          <Ionicons name="location-outline" size={18} color={Brand.primary} />
          <Text style={styles.text}>Add location</Text>
        </TouchableOpacity>
      )}
      <LocationPicker visible={open} initial={value} title="Organisation location" onClose={() => setOpen(false)} onPick={(p) => { setOpen(false); onChange(toGeo(p)); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  address: { fontSize: 13, color: Brand.textMuted, marginTop: 8, lineHeight: 18 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: Radius.pill, backgroundColor: Brand.primarySoft },
  add: { borderRadius: Radius.md, paddingVertical: 13, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Brand.borderStrong },
  text: { color: Brand.primary, fontWeight: '700', fontSize: 14 },
});
