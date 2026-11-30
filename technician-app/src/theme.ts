export const C = {
  brand: '#0F766E',
  brandDark: '#0A4A4F',
  brandSoft: '#DDF1EE',
  brandInk: '#FFFFFF',
  accent: '#E5A100',
  crit: '#C0332B',
  critBg: '#FCE8E6',
  warn: '#B45309',
  warnBg: '#FDF1E3',
  ok: '#1E7B46',
  okBg: '#E4F4EA',
  info: '#1F6F9F',
  infoBg: '#E1EEF5',
  ink: '#1B2B2C',
  muted: '#5E6C6B',
  bg: '#F6F4EF',
  surface: '#FFFFFF',
  line: '#E5E0D4',
};
export const R = { card: 18, btn: 14, pill: 99, hero: 30 };
export const SHADOW = {
  shadowColor: '#0B2A3C',
  shadowOpacity: 0.09,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 5 },
  elevation: 3,
} as const;
export const PRI = { urgent: C.crit, high: C.warn, normal: '#9FB0B9' } as const;
