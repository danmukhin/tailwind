/**
 * Tailwind v3 (pure JS). We don't use v4 because its native file scanner is blocked by
 * Windows Smart App Control on the dev laptop.
 *
 * Palette from FAA VFR sectional charts: pale chart paper, airspace blue for structure,
 * chart magenta for actions and the catch zone (magenta = controlled airspace around an
 * airport on real charts). Corners are square throughout; no shadows.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Archivo', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        paper: '#F3F6EE',
        lowland: '#DCE9D3',
        ink: { DEFAULT: '#000000', 2: '#4A5560' },
        aero: { DEFAULT: '#2253A3', light: '#C9D6EC' },
        magenta: { DEFAULT: '#B0247A', dark: '#8E1A61', tint: '#F3DCEA' },
        tier: {
          common: '#4A5560',
          uncommon: '#2253A3',
          rare: '#0E7C66',
          epic: '#6B3FA0',
          legendary: '#C98A00',
        },
      },
      keyframes: {
        stamp: {
          '0%': { transform: 'scale(1.6)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      animation: {
        stamp: 'stamp 0.3s cubic-bezier(0.2, 0.9, 0.3, 1.2) both',
      },
    },
  },
  plugins: [],
};
