import type { Config } from 'tailwindcss';

// Tokens da marca (espelham @mobloc/ui).
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'brand-navy': '#2B3A58',
        'brand-blue': '#2E66A5',
        'brand-yellow': '#FCC917',
        'brand-green': '#3DDC4F',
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
