/**
 * Tokens de design da Mobloc, extraídos da logo.
 * Fonte única para o painel (Tailwind) e o app (React Native).
 */
export const colors = {
  brandNavy: '#2B3A58', // texto principal, header, "mob"
  brandBlue: '#2E66A5', // primária: botões, links, "loc"
  brandYellow: '#FCC917', // energia: bateria, CTA secundário, alertas positivos
  bg: '#F7F7F7', // fundo claro
  white: '#FFFFFF',
  success: '#2E9E5B',
  warning: '#FCC917',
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
