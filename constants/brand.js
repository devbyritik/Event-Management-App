// HeckFest brand palette — "Studio Minimal".
// Monochrome stone neutrals + a bold orange accent. This is the modern,
// confident look used by apps like Linear, Vercel and Framer: a tightly-held
// palette with ONE pop color (orange, not purple), used sparingly.
//
// Rules we're following:
//   - No rainbow gradients anywhere.
//   - Near-black is the "primary action" color (buttons, focused borders).
//   - Orange is the ONLY accent — used for links, the active tab underline,
//     a single badge. Overusing it kills the effect.
//   - Backgrounds stay in a tight warm-neutral range; nothing cool or clinical.
export const Brand = {
  // Canvas / surfaces
  canvas: '#FAFAF9',          // stone-50
  background: '#FAFAF9',      // alias for @react-navigation theme
  surface: '#FFFFFF',
  surfaceAlt: '#F5F5F4',      // stone-100

  // Text
  text: '#0C0A09',            // stone-950 — the inky near-black
  textMuted: '#52525B',       // zinc-600
  textSubtle: '#78716C',      // stone-500
  placeholder: '#A8A29E',     // stone-400

  // Primary — near-black. Buttons, focused borders, header titles.
  primary: '#18181B',         // zinc-900
  primaryHover: '#0C0A09',
  primarySoft: '#F4F4F5',

  // Accent — a single bold orange. Reserve it for links, the tab indicator,
  // and small badges. It's the one color that should "sing".
  accent: '#EA580C',          // orange-600
  accentHover: '#C2410C',
  accentSoft: '#FFEDD5',

  // Semantic
  error: '#DC2626',
  errorBg: '#FEF2F2',
  success: '#16A34A',

  // Lines
  border: '#E7E5E4',          // stone-200
  borderStrong: '#D6D3D1',
  borderFocus: '#18181B',
  inputBorder: '#D6D3D1',     // stone-300

  // Hero (the dark panel on auth / splash)
  hero: '#18181B',
  heroText: '#FAFAF9',
  heroTextMuted: '#A8A29E',
  heroAccent: '#FB923C',      // orange-400 reads better on black than orange-600

  // Legacy aliases — some older screens still refer to these names.
  deep: '#18181B',
  deeper: '#09090B',
  lavender: '#A8A29E',
  primaryLight: '#52525B',
};

// Kept as arrays for back-compat with any legacy import.
// Both ends are the same color: the UI is flat, no gradients.
export const BrandGradient = [Brand.primary, Brand.primary];
export const DeepGradient = [Brand.hero, '#09090B'];
