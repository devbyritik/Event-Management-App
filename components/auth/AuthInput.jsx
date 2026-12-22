import { Ionicons } from '@expo/vector-icons';
import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Brand } from '../../constants/brand';

// Clean input: small label above a soft bordered field. The border turns
// indigo on focus and the field background lifts to white.
// Styles are declared outside render and the border color is the only
// per-render style change on the field, to minimise layout thrashing that
// can dismiss the Android keyboard.
const AuthInput = forwardRef(function AuthInput(
  { label, hint, error, secure = false, icon, dense = false, style, onFocus, onBlur, ...inputProps },
  ref
) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secure);

  const borderColor = error ? Brand.error : focused ? Brand.borderFocus : Brand.inputBorder;
  const backgroundColor = focused || error ? Brand.surface : Brand.surfaceAlt;

  return (
    <View style={[styles.wrapper, dense && styles.wrapperDense, style]}>
      {label ? <Text style={[styles.label, dense && styles.labelDense]}>{label}</Text> : null}
      <View style={[styles.field, dense && styles.fieldDense, { borderColor, backgroundColor }]}>
        {icon ? (
          <Ionicons
            name={icon}
            size={18}
            color={error ? Brand.error : focused ? Brand.primary : Brand.textSubtle}
            style={styles.icon}
          />
        ) : null}
        <TextInput
          ref={ref}
          style={styles.input}
          placeholderTextColor={Brand.placeholder}
          selectionColor={Brand.primary}
          cursorColor={Brand.primary}
          secureTextEntry={hidden}
          underlineColorAndroid="transparent"
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          {...inputProps}
        />
        {secure ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityRole="button" accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={19} color={Brand.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hintText}>{hint}</Text>
      ) : null}
    </View>
  );
});

export default AuthInput;

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  // `dense`: shorter field and tighter spacing (Sign-up).
  wrapperDense: { marginBottom: 12 },
  labelDense: { marginBottom: 6 },
  fieldDense: { height: 46 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Brand.text,
    marginBottom: 8,
    letterSpacing: 0.1,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    height: 52,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    color: Brand.text,
    paddingVertical: 0,
    letterSpacing: 0.1,
  },
  icon: { marginRight: 10 },
  errorText: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  hintText: { color: Brand.textSubtle, fontSize: 12, marginTop: 6, marginLeft: 2 },
});
