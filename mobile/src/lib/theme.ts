/**
 * IKR Accounts design tokens. Every screen and component takes its colours, sizes and type from here, so the look
 * changes in one place. The web portal uses the same values (src/app/globals.css, :root).
 */
export const C = {
  bg: '#F4F5F7', surface: '#FFFFFF', sunken: '#EEF0F3',
  ink: '#0E1726', ink2: '#3B4556', muted: '#7A8597', faint: '#A9B1BE', line: '#E6E9EE',
  // brand: the IKR orange of the logo, used for the main action and the current place, sparingly
  brand: '#E8590C', brandDark: '#C2410C', brandSoft: '#FFF1E8',
  // the dark "hero" surface on the home screen and sign-in
  night: '#0F172A', night2: '#1E293B', nightInk: '#E2E8F0', nightMuted: '#94A3B8',
  good: '#0E9F6E', goodSoft: '#E6F6EF', bad: '#D92D20', badSoft: '#FDECEA', warn: '#B54708', warnSoft: '#FEF3E2', info: '#2563EB', infoSoft: '#EAF1FE',
};

/** Chart series in a fixed order (validated for colour-blind separation): income, costs, net / third series. */
export const SERIES = ['#257DE0', '#F47230', '#00B894'];
export const NEG = '#EC4647';

/** One colour and icon per entry type, used for the round type badge in lists and the Add menu. */
export const TYPE_STYLE: Record<string, { color: string; soft: string; icon: string; sign: 1 | -1 | 0 }> = {
  sale: { color: '#0E9F6E', soft: '#E6F6EF', icon: 'receipt-outline', sign: 1 },
  receipt: { color: '#0284C7', soft: '#E6F3FA', icon: 'arrow-down-circle-outline', sign: 1 },
  purchase: { color: '#EA580C', soft: '#FFF1E8', icon: 'cart-outline', sign: -1 },
  expense: { color: '#D92D20', soft: '#FDECEA', icon: 'card-outline', sign: -1 },
  undistributed: { color: '#9333EA', soft: '#F4EBFD', icon: 'hourglass-outline', sign: -1 },
  withdrawal: { color: '#4F46E5', soft: '#EEEDFD', icon: 'arrow-up-circle-outline', sign: -1 },
  capital: { color: '#0D9488', soft: '#E6F5F3', icon: 'wallet-outline', sign: 1 },
  transfer: { color: '#64748B', soft: '#EFF2F5', icon: 'swap-horizontal-outline', sign: 0 },
};

export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };
export const R = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

export const T = {
  display: { fontSize: 32, fontWeight: '800' as const, letterSpacing: -0.5 },
  h1: { fontSize: 24, fontWeight: '800' as const, letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: '700' as const },
  h3: { fontSize: 15, fontWeight: '700' as const },
  body: { fontSize: 15 },
  small: { fontSize: 13 },
  tiny: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 0.4 },
};

export const shadow = {
  shadowColor: '#0F172A', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
};
