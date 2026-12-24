// Festangan brand palette — "Soft Glass".
//
// The look of the redesigned Home / Discover / Messages / Profile screens:
//   - Soft lavender canvas, white rounded cards with thin lavender borders.
//   - Indigo-violet is the primary action color (buttons, active tabs, links).
//   - The orange accent is used sparingly for highlights (countdowns, badges, "featured").
//   - Deep ink text on light surfaces; violet gradient for hero areas.
//
// Every screen reads its colors from here, so the whole app can be re-themed
// from this one file.
export const Brand = {
  // Canvas / surfaces
  canvas: '#F3EFFC',          // soft lavender (the pastel screens' main tone)
  background: '#F3EFFC',      // alias for @react-navigation theme
  surface: '#FFFFFF',
  surfaceAlt: '#F3F0FD',

  // Text
  text: '#1F1A3D',            // deep ink
  textMuted: '#5B5678',
  textSubtle: '#6B6785',
  placeholder: '#9A94B8',
  onPrimary: '#FFFFFF',

  // Primary — indigo
  primary: '#4F46E5',         // indigo-600
  primaryHover: '#4338CA',    // indigo-700
  primaryDark: '#3730A3',     // indigo-800
  primarySoft: '#EFEBFF',     // soft lavender
  primaryBorder: '#D6CCFA',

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
  violetSoft: '#F1E9FF',

  // Lines
  border: '#E9E5F5',
  borderStrong: '#D3CCE8',
  borderFocus: '#4F46E5',
  inputBorder: '#E0DAF2',

  // Hero (violet areas: auth header, banners, cards on a colored background)
  hero: '#5B3FD9',
  heroAlt: '#7B5CFA',
  heroText: '#FFFFFF',
  heroTextMuted: '#E4DEFF',
  heroAccent: '#FDBA74',

  overlay: 'rgba(20, 16, 48, 0.5)',

  // Legacy aliases — older screens may still refer to these names.
  deep: '#1E1B4B',
  deeper: '#14123A',
  lavender: '#C7D2FE',
  primaryLight: '#818CF8',
};

// Gradients (used with expo-linear-gradient)
export const BrandGradient = ['#7B5CFA', '#5B3FD9'];
export const DeepGradient = ['#7B5CFA', '#5B3FD9'];
export const ImageScrimGradient = ['rgba(20,16,48,0)', 'rgba(20,16,48,0.85)'];

export const Radius = { sm: 10, md: 14, lg: 20, xl: 24, pill: 999 };

// Soft, violet-tinted shadows. Spread into a style: { ...Shadow.md }
export const Shadow = {
  sm: {
    shadowColor: '#5B3FD9',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: '#5B3FD9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  lg: {
    shadowColor: '#5B3FD9',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 6,
  },
};

// Shared header look for stack (modal) screens.
export const HeaderOptions = {
  headerStyle: { backgroundColor: Brand.canvas },
  headerTintColor: Brand.text,
  headerTitleStyle: { fontWeight: '800', fontSize: 17, color: Brand.text },
  headerShadowVisible: false,
};
