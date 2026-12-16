/**
 * Tailwind v3 (pure JS). We don't use v4 because its native file scanner is blocked by
 * Windows Smart App Control on the dev laptop.
 *
 * Jade brand (decided 2026-12-02). Light "clear sky" surfaces, deep indigo ink, jade as the one
 * brand and action colour (white text on it, 5.2:1). Titles are Barlow Semi Condensed, reading text
 * is Barlow, and flight data (airport codes, counts, altitude, speed, age, distance) is Departure Mono
 * as plain text, always with its unit. Rarity uses the "Sea glass" scheme: greens drifting into teal
 * and deep petrol, gold for Legendary. Three steps per tier: soft (backgrounds), solid (marks;
 * checked for protan, deutan and tritan colour blindness, worst pair dE 7.3), ink (text, 4.5:1).
 * Type has seven sizes only: every Tailwind size name maps onto one of them (see fontSize).
 * @type {import('tailwindcss').Config}
 */
export default {
  // `dark:` styles apply under html.dark, except inside the parts kept light (.theme-light: the games,
  // the cards, the outage strip).
  darkMode: ['variant', '&:is(.dark *):not(.theme-light, .theme-light *)'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    fontSize: {
      // label · small · body · subtitle (card titles) · title (sections) · display (page titles) · data
      xs: ['12px', { lineHeight: '16px' }],
      sm: ['14px', { lineHeight: '20px' }],
      base: ['16px', { lineHeight: '24px' }],
      lg: ['16px', { lineHeight: '24px' }],
      xl: ['22px', { lineHeight: '28px' }],
      '2xl': ['28px', { lineHeight: '32px' }],
      '3xl': ['28px', { lineHeight: '32px' }],
      '4xl': ['44px', { lineHeight: '44px' }],
      '5xl': ['44px', { lineHeight: '44px' }],
      '6xl': ['56px', { lineHeight: '56px' }],
      label: ['12px', { lineHeight: '16px' }],
      small: ['14px', { lineHeight: '20px' }],
      body: ['16px', { lineHeight: '24px' }],
      subtitle: ['22px', { lineHeight: '28px' }],
      title: ['28px', { lineHeight: '32px' }],
      display: ['44px', { lineHeight: '44px' }],
      data: ['56px', { lineHeight: '56px' }],
    },
    extend: {
      fontFamily: {
        display: ['"Barlow Semi Condensed"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Barlow', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Departure Mono"', 'ui-monospace', 'monospace'],
      },
      // Colours are CSS variables (index.css), so the dark theme (2026-12-16, the user: "add a dark mode
      // for the website") swaps them all at once: `html.dark` holds the dark values.
      colors: {
        cloud: { DEFAULT: 'rgb(var(--cloud) / <alpha-value>)', 100: 'rgb(var(--cloud-100) / <alpha-value>)', 200: 'rgb(var(--cloud-200) / <alpha-value>)', 300: 'rgb(var(--cloud-300) / <alpha-value>)' },
        // Raised surfaces (dialogs, panels, inputs): white in the light theme, a lifted navy in the dark.
        paper: 'rgb(var(--paper) / <alpha-value>)',
        ink: { DEFAULT: 'rgb(var(--ink) / <alpha-value>)', muted: 'rgb(var(--ink-muted) / <alpha-value>)', faint: 'rgb(var(--ink-faint) / <alpha-value>)', hover: 'rgb(var(--ink-hover) / <alpha-value>)', press: 'rgb(var(--ink-press) / <alpha-value>)' },
        jade: { DEFAULT: 'rgb(var(--jade) / <alpha-value>)', light: 'rgb(var(--jade-light) / <alpha-value>)', dark: 'rgb(var(--jade-dark) / <alpha-value>)', soft: 'rgb(var(--jade-soft) / <alpha-value>)', night: '#0E2A26' },
        // Text on a jade fill (white in light; near-black on the dark theme's lighter jade).
        'on-jade': 'rgb(var(--on-jade) / <alpha-value>)',
        caught: 'rgb(var(--caught) / <alpha-value>)',
        tier: {
          common: { DEFAULT: 'rgb(var(--common) / <alpha-value>)', soft: 'rgb(var(--common-soft) / <alpha-value>)', ink: 'rgb(var(--common-ink) / <alpha-value>)' },
          uncommon: { DEFAULT: 'rgb(var(--uncommon) / <alpha-value>)', soft: 'rgb(var(--uncommon-soft) / <alpha-value>)', ink: 'rgb(var(--uncommon-ink) / <alpha-value>)' },
          rare: { DEFAULT: 'rgb(var(--rare) / <alpha-value>)', soft: 'rgb(var(--rare-soft) / <alpha-value>)', ink: 'rgb(var(--rare-ink) / <alpha-value>)' },
          epic: { DEFAULT: 'rgb(var(--epic) / <alpha-value>)', soft: 'rgb(var(--epic-soft) / <alpha-value>)', ink: 'rgb(var(--epic-ink) / <alpha-value>)' },
          legendary: { DEFAULT: 'rgb(var(--legendary) / <alpha-value>)', soft: 'rgb(var(--legendary-soft) / <alpha-value>)', ink: 'rgb(var(--legendary-ink) / <alpha-value>)' },
        },
      },
      borderRadius: {
        card: '10px',
      },
      boxShadow: {
        // Only for layers that float above the page (map panel, popovers, toasts).
        float: 'var(--shadow-float)',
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
        lockpop: 'lockpop 0.32s cubic-bezier(0.2, 0.8, 0.2, 1) 0.32s both',
        rise: 'rise 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        page: 'page 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
    },
  },
  plugins: [],
};
