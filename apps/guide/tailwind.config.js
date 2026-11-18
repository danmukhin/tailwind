/**
 * Tailwind v3 (pure JS; v4's native scanner is blocked by Smart App Control on the dev laptop).
 * Connection Guide is dark and cinematic: a night-time map, light type, one bright route colour.
 * Same type family as Tailwind (Barlow + Barlow Semi Condensed); structure from type and thin rules.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Barlow Semi Condensed"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Barlow', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        night: { DEFAULT: '#0B0F17', 800: '#121826', 700: '#1B2333', 600: '#2A3447' },
        mist: { DEFAULT: '#E8EEF9', muted: '#9AA6BD', faint: '#647089' },
        route: { DEFAULT: '#FFB547', dark: '#E59A22' },
        rail: '#5DCAA5',
      },
    },
  },
  plugins: [],
};
