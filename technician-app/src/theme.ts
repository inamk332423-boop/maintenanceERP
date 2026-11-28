export const C = {
  brand: '#0B5E92',
  brandDark: '#07405F',
  brandSoft: '#E3F0F8',
  brandInk: '#FFFFFF',
  accent: '#F5A524',
  crit: '#C0332B',
  critBg: '#FCE8E6',
  warn: '#B45309',
  warnBg: '#FDF1E3',
  ok: '#1E7B46',
  okBg: '#E4F4EA',
  info: '#0B5E92',
  infoBg: '#E3F0F8',
  ink: '#10222B',
  muted: '#5F7079',
  bg: '#F2F5F8',
  surface: '#FFFFFF',
  line: '#E4EAEE',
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
