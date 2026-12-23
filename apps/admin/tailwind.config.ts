import type { Config } from 'tailwindcss';

// Tokens da marca (Manual de Identidade v4; espelham @mobloc/ui).
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'brand-navy': '#2A3A59', // azul-noite: texto, títulos, "mob"
        'brand-blue': '#2D65A2', // azul Mobloc: primária, "loc"
        'brand-yellow': '#FCCA18', // amarelo-raio: energia (nunca sobre branco)
        'brand-green': '#1BE23B', // verde elétrico: selo "100% elétrico" (nunca texto sobre claro)
        'brand-deep': '#0A2463', // azul profundo: fundos de destaque com branco
        'brand-sky': '#19A7FF', // azul-céu: "loc" da logo negativa, detalhes sobre escuro
        nevoa: '#EEF2F7',
        grafite: '#3B4252',
        bg: '#F7F7F7',
        border: '#E3E6EC',
        muted: '#6B7489',
        success: '#2E9E5B',
        danger: '#D64545',
      },
      fontFamily: { sans: ['var(--font-poppins)', 'Nunito', 'system-ui', 'sans-serif'] },
      borderRadius: { xl: '14px' },
    },
  },
  plugins: [],
} satisfies Config;
