/**
 * Tailwind v3 (pure JS). We don't use v4 because its native file scanner is blocked by
 * Windows Smart App Control on the dev laptop.
 *
 * "Clear sky" pastel theme. Light surfaces, deep indigo ink, soft coral as the one action color
 * (catching and XP). Type is Barlow, a family drawn from highway signage: Barlow for text,
 * Barlow Semi Condensed for headings and flight data (codes, altitudes, numbers).
 * Structure comes from type and thin rules, not boxes: cards only for things that float.
 * Rarity has three steps per tier: pastel (backgrounds), solid (marks/charts, validated
 * with the dataviz skill's validate_palette.js), ink (readable text).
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
        cloud: { DEFAULT: '#F3F6FC', 100: '#E8EDFA', 200: '#DCE3F5', 300: '#C7D1EC' },
        ink: { DEFAULT: '#1E2A4A', muted: '#56617F', faint: '#8590AA', hover: '#2A3864', press: '#16203A' },
        coral: { DEFAULT: '#FF8E72', light: '#FF9F87', dark: '#F5704F', soft: '#FFE3DA' },
        caught: '#12734F',
        tier: {
          common: { DEFAULT: '#8B96B0', soft: '#EDF0F5', ink: '#56617F' },
          uncommon: { DEFAULT: '#1BAF7A', soft: '#DDF5EC', ink: '#12734F' },
          rare: { DEFAULT: '#2A78D6', soft: '#DDEBFB', ink: '#1C5CAB' },
          epic: { DEFAULT: '#E87BA4', soft: '#FBE4EE', ink: '#A3355F' },
          legendary: { DEFAULT: '#EDA100', soft: '#FDF0D2', ink: '#8A5D00' },
        },
      },
      borderRadius: {
        card: '10px',
      },
      boxShadow: {
        // Only for layers that float above the page (map panel, popovers, toasts).
        float: '0 1px 2px rgb(30 42 74 / 0.08), 0 8px 24px rgb(30 42 74 / 0.10)',
      },
      keyframes: {
        sweep: { to: { transform: 'rotate(360deg)' } },
        pulse_ring: {
          '0%': { transform: 'scale(0.6)', opacity: '0.7' },
          '100%': { transform: 'scale(1.8)', opacity: '0' },
        },
        page: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fade: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        refill: { '0%': { transform: 'scaleX(0)' }, '100%': { transform: 'scaleX(1)' } },
        lockpop: { '0%': { transform: 'scale(1.9)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        rise: {
          '0%': { transform: 'translateY(6px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
      animation: {
        sweep: 'sweep 5s linear infinite',
        'pulse-ring': 'pulse_ring 1.8s ease-out infinite',
        fade: 'fade 0.3s ease-out both',
        refill: 'refill 10s linear both',
        lockpop: 'lockpop 0.32s cubic-bezier(0.2, 0.8, 0.2, 1) 0.32s both',
        rise: 'rise 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        page: 'page 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
    },
  },
  plugins: [],
};
