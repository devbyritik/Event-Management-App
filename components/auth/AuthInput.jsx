import { Ionicons } from '@expo/vector-icons';
import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Brand } from '../../constants/brand';

// Editorial input: small uppercase label above a clean bordered field,
// no leading icon (icons on every field read as noisy). The border darkens
// to near-black on focus — no purple, no glow.
// Styles are declared outside render and the border color is the only
// per-render style change on the field, to minimise layout thrashing that
// can dismiss the Android keyboard.
const AuthInput = forwardRef(function AuthInput(
  { label, hint, error, secure = false, style, onFocus, onBlur, ...inputProps },
  ref
) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(secure);

  const borderColor = error ? Brand.error : focused ? Brand.borderFocus : Brand.inputBorder;

  return (
    <View style={[styles.wrapper, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.field, { borderColor }]}>
        <TextInput
          ref={ref}
          style={styles.input}
          placeholderTextColor={Brand.placeholder}
          selectionColor={Brand.text}
          cursorColor={Brand.text}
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
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: Brand.textMuted,
    marginBottom: 8,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 50,
    backgroundColor: Brand.surface,
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    color: Brand.text,
    paddingVertical: 0,
    letterSpacing: 0.1,
  },
  errorText: { color: Brand.error, fontSize: 12.5, marginTop: 6, marginLeft: 2 },
  hintText: { color: Brand.textSubtle, fontSize: 12, marginTop: 6, marginLeft: 2 },
});
