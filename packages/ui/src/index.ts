/**
 * Tokens de design da Mobloc, extraídos da logo.
 * Fonte única para o painel (Tailwind) e o app (React Native).
 */
export const colors = {
  // Manual de Identidade v4
  brandNavy: '#2A3A59', // azul-noite: texto principal, header, "mob"
  brandBlue: '#2D65A2', // azul Mobloc: botões, links, "loc"
  brandYellow: '#FCCA18', // amarelo-raio: energia, bateria (nunca sobre branco)
  brandGreen: '#1BE23B', // verde elétrico: selo "100% elétrico"
  brandDeep: '#0A2463', // azul profundo: fundos de destaque
  brandSky: '#19A7FF', // azul-céu: "loc" da logo negativa
  nevoa: '#EEF2F7',
  grafite: '#3B4252',
  bg: '#F7F7F7', // fundo claro
  white: '#FFFFFF',
  success: '#2E9E5B',
  warning: '#FCCA18',
  danger: '#D64545',
  muted: '#6B7489',
} as const;

export const typography = {
  fontFamily: "'Poppins', 'Nunito', system-ui, sans-serif",
  weights: { regular: 400, medium: 500, semibold: 600, bold: 700 },
} as const;

export const radius = { sm: 6, md: 10, lg: 16, pill: 999 } as const;

/** Cor da barra de "vida útil" da locação conforme o % decorrido. */
export function corVidaUtil(percentualDecorrido: number): string {
  if (percentualDecorrido >= 90) return colors.danger;
  if (percentualDecorrido >= 70) return colors.brandYellow;
  return colors.success;
}

/** Preset para `tailwind.config` (theme.extend.colors). */
export const tailwindColors = {
  'brand-navy': colors.brandNavy,
  'brand-blue': colors.brandBlue,
  'brand-yellow': colors.brandYellow,
  bg: colors.bg,
} as const;
