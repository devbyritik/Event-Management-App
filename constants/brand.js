// HeckFest brand palette — "Indigo Night".
//
// A calm, professional theme built around the logo:
//   - Indigo is the primary action color (buttons, active tabs, links).
//   - The logo's orange spark is the accent — used sparingly for highlights
//     (countdowns, badges, "featured" moments).
//   - Cool slate neutrals keep text readable and surfaces clean.
//   - Deep indigo-navy for hero areas (auth header, splash, profile banner).
//
// Every screen reads its colors from here, so the whole app can be re-themed
// from this one file.
export const Brand = {
  // Canvas / surfaces
  canvas: '#F5F6FB',
  background: '#F5F6FB',      // alias for @react-navigation theme
  surface: '#FFFFFF',
  surfaceAlt: '#F0F2F8',

  // Text
  text: '#0F172A',            // slate-900
  textMuted: '#475569',       // slate-600
  textSubtle: '#64748B',      // slate-500
  placeholder: '#94A3B8',     // slate-400
  onPrimary: '#FFFFFF',

  // Primary — indigo
  primary: '#4F46E5',         // indigo-600
  primaryHover: '#4338CA',    // indigo-700
  primaryDark: '#3730A3',     // indigo-800
  primarySoft: '#EEF2FF',     // indigo-50
  primaryBorder: '#C7D2FE',   // indigo-200

  // Accent — the logo's orange
  accent: '#F97316',          // orange-500
  accentHover: '#EA580C',
  accentText: '#C2410C',      // orange-700 — readable on light backgrounds
  accentSoft: '#FFF1E6',

  // Semantic
  success: '#059669',
  successSoft: '#DCFCE7',
  error: '#DC2626',
  errorBg: '#FEF2F2',
  errorSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  info: '#0284C7',
  infoSoft: '#E0F2FE',
  violet: '#7C3AED',
  violetSoft: '#F3E8FF',

  // Lines
  border: '#E4E7EF',
  borderStrong: '#CBD5E1',
  borderFocus: '#4F46E5',
  inputBorder: '#D9DEE8',

  // Hero (dark areas: auth header, splash, profile banner)
  hero: '#1E1B4B',            // indigo-950
  heroAlt: '#312E81',         // indigo-900
  heroText: '#FFFFFF',
  heroTextMuted: '#C7D2FE',
  heroAccent: '#FDBA74',

  overlay: 'rgba(15, 23, 42, 0.55)',

  // Legacy aliases — older screens may still refer to these names.
  deep: '#1E1B4B',
  deeper: '#14123A',
  lavender: '#C7D2FE',
  primaryLight: '#818CF8',
};

// Gradients (used with expo-linear-gradient)
export const BrandGradient = ['#6366F1', '#4F46E5'];
export const DeepGradient = ['#312E81', '#1E1B4B'];
export const ImageScrimGradient = ['rgba(15,23,42,0)', 'rgba(15,23,42,0.85)'];

export const Radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

// Soft, indigo-tinted shadows. Spread into a style: { ...Shadow.md }
export const Shadow = {
  sm: {
    shadowColor: '#1E1B4B',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: '#1E1B4B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  lg: {
    shadowColor: '#1E1B4B',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 6,
  },
};

// Shared header look for stack (modal) screens.
export const HeaderOptions = {
  headerStyle: { backgroundColor: Brand.surface },
  headerTintColor: Brand.text,
  headerTitleStyle: { fontWeight: '700', fontSize: 17, color: Brand.text },
  headerShadowVisible: false,
};
