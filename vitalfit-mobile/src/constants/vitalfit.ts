import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const VitalPalette = {
  light: {
    bg: '#ECFDF5',
    card: '#FFFFFF',
    cardElevated: '#F0F8F6',
    text: '#0F172A',
    textMuted: '#475569',
    border: '#E1F2ED',
    inputBorder: '#CBD5E1',
    ring: '#059669',
    focusRing: 'rgba(5, 150, 105, 0.18)',
    // Brand emerald (use #059669 for rings/borders/icons; #047857/#065F46 for text & solid CTAs >= 4.5:1)
    primary: '#059669',
    primaryHover: '#047857',
    primarySoft: '#D1FAE5',
    primaryText: '#065F46', // 7.68:1 on #FFFFFF, 6.78:1 on #D1FAE5
    primaryLink: '#047857', // 5.48:1 on #FFFFFF, 5.21:1 on #ECFDF5
    primaryBtnBg: '#047857', // 5.48:1 with #FFFFFF
    primaryBtnBgHover: '#065F46',
    primaryBtnText: '#FFFFFF',
    // Athletic Orange CTA (MASTER.md #EA580C + #000000 = 5.90:1)
    accent: '#EA580C',
    accentSoft: '#FFEDD5',
    accentText: '#9A3412', // 6.38:1 on #FFEDD5, 8.11:1 on #FFFFFF
    accentBtnBg: '#EA580C',
    accentBtnBgHover: '#DC4F09',
    accentBtnText: '#000000',
    // Macros (fills + WCAG >= 4.5:1 label text on soft pills)
    protein: '#2563EB',
    proteinSoft: '#DBEAFE',
    proteinText: '#1D4ED8', // 5.49:1 on #DBEAFE
    carbs: '#EA580C',
    carbsSoft: '#FFEDD5',
    carbsText: '#9A3412', // 6.38:1 on #FFEDD5
    fats: '#DB2777',
    fatsSoft: '#FCE7F3',
    fatsText: '#BE185D', // 5.14:1 on #FCE7F3
    // Semantic danger / error
    danger: '#DC2626', // 4.83:1 on #FFFFFF and with #FFFFFF
    dangerSoft: '#FEE2E2',
    dangerText: '#B91C1C', // 5.30:1 on #FEE2E2
    dangerBtnText: '#FFFFFF',
    tabBar: '#FFFFFF',
  },
  dark: {
    bg: '#091210',
    card: '#111D1A',
    cardElevated: '#182924',
    text: '#F8FAFC',
    textMuted: '#94A3B8',
    border: '#1E332D',
    inputBorder: '#2C4A41',
    ring: '#10B981',
    focusRing: 'rgba(16, 185, 129, 0.25)',
    primary: '#10B981',
    primaryHover: '#34D399',
    primarySoft: '#064E3B',
    primaryText: '#6EE7B7', // 6.38:1 on #064E3B
    primaryLink: '#34D399', // 8.99:1 on #111D1A
    primaryBtnBg: '#10B981',
    primaryBtnBgHover: '#34D399',
    primaryBtnText: '#022C22', // 5.97:1 on #10B981
    accent: '#FB923C',
    accentSoft: '#7C2D12',
    accentText: '#FED7AA', // 6.92:1 on #7C2D12
    accentBtnBg: '#FB923C',
    accentBtnBgHover: '#FDBA74',
    accentBtnText: '#000000', // 9.28:1 on #FB923C
    protein: '#60A5FA',
    proteinSoft: '#1E3A8A',
    proteinText: '#BFDBFE',
    carbs: '#FB923C',
    carbsSoft: '#7C2D12',
    carbsText: '#FED7AA',
    fats: '#F472B6',
    fatsSoft: '#831843',
    fatsText: '#FBCFE8',
    danger: '#F87171',
    dangerSoft: '#450A0A',
    dangerText: '#FCA5A5', // 8.51:1 on #450A0A
    dangerBtnText: '#091210',
    tabBar: '#0D1714',
  },
} as const;

export type VitalTheme = (typeof VitalPalette)['light'] | (typeof VitalPalette)['dark'];

export const VitalFonts = {
  display: 'Barlow Condensed',
  body: 'Barlow',
  mono: Platform.select({
    ios: 'ui-monospace',
    android: 'monospace',
    web: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    default: 'monospace',
  }),
} as const;

export function displayFont(
  weight: '400' | '500' | '600' | '700' | '800' = '700'
): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  return {
    fontFamily: VitalFonts.display,
    fontWeight: weight,
  };
}

export function bodyFont(
  weight: '300' | '400' | '500' | '600' | '700' | '800' = '400'
): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  return {
    fontFamily: VitalFonts.body,
    fontWeight: weight,
  };
}

export const VitalSpacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
  '3xl': 64,
} as const;

export const VitalRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 9999,
} as const;

export const VitalTypography = {
  heroMetric: {
    fontFamily: VitalFonts.display,
    fontWeight: '700',
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,
  pageTitle: {
    fontFamily: VitalFonts.display,
    fontWeight: '700',
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: 0.2,
  } satisfies TextStyle,
  sectionTitle: {
    fontFamily: VitalFonts.display,
    fontWeight: '700',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.2,
  } satisfies TextStyle,
  cardTitle: {
    fontFamily: VitalFonts.body,
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 22,
  } satisfies TextStyle,
  body: {
    fontFamily: VitalFonts.body,
    fontWeight: '400',
    fontSize: 15,
    lineHeight: 22,
  } satisfies TextStyle,
  bodySemi: {
    fontFamily: VitalFonts.body,
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 20,
  } satisfies TextStyle,
  caption: {
    fontFamily: VitalFonts.body,
    fontWeight: '500',
    fontSize: 12,
    lineHeight: 16,
  } satisfies TextStyle,
  label: {
    fontFamily: VitalFonts.body,
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.5,
  } satisfies TextStyle,
} as const;

export const VitalElevation = {
  flat: {} satisfies ViewStyle,
  subtle: Platform.select<ViewStyle>({
    web: { boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)' },
    default: {},
  }),
  cardHover: Platform.select<ViewStyle>({
    web: { boxShadow: '0 6px 14px rgba(5, 150, 105, 0.08)' },
    default: {},
  }),
  modal: Platform.select<ViewStyle>({
    web: { boxShadow: '0 20px 25px rgba(15, 23, 42, 0.16)' },
    default: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.14,
      shadowRadius: 20,
      elevation: 10,
    },
  }),
} as const;
