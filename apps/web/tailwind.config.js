/**
 * Tailwind v3 (pure JS). We don't use v4 because its native file scanner is blocked by
 * Windows Smart App Control on the dev laptop.
 *
 * Palette "clear day": spotting happens outside, looking up. Pale sky, white cloud
 * surfaces, deep navy ink, and windsock orange as the single action color.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Atkinson Hyperlegible"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Atkinson Hyperlegible Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        air: { DEFAULT: '#EAF2F8', deep: '#D6E6F2' },
        cloud: '#FFFFFF',
        ink: { DEFAULT: '#102A43', soft: '#334E68' },
        haze: '#627D98',
        line: '#D9E2EC',
        windsock: { DEFAULT: '#FF5A1F', dark: '#E04812', tint: '#FFE8DE' },
        tier: {
          common: '#829AB1',
          uncommon: '#2E9E83',
          rare: '#2F6FDB',
          epic: '#7C4DDB',
          legendary: '#D99A00',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgb(16 42 67 / 0.06), 0 4px 16px rgb(16 42 67 / 0.06)',
        lift: '0 2px 4px rgb(16 42 67 / 0.08), 0 12px 32px rgb(16 42 67 / 0.12)',
      },
      keyframes: {
        caught: {
          '0%': { transform: 'scale(0.6)', opacity: '0' },
          '50%': { transform: 'scale(1.08)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      animation: {
        caught: 'caught 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both',
      },
    },
  },
  plugins: [],
};
