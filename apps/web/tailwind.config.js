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
      colors: {
        cloud: { DEFAULT: '#F3F6FC', 100: '#E8EDFA', 200: '#DCE3F5', 300: '#C7D1EC' },
        ink: { DEFAULT: '#1E2A4A', muted: '#56617F', faint: '#8590AA', hover: '#2A3864', press: '#16203A' },
        jade: { DEFAULT: '#0F7A68', light: '#2C8A7A', dark: '#0C6354', soft: '#DDECEA', night: '#0E2A26' },
        caught: '#0C6354',
        tier: {
          common: { DEFAULT: '#B6C7C6', soft: '#F3F6F6', ink: '#607175' },
          uncommon: { DEFAULT: '#55A69C', soft: '#E4F1EF', ink: '#3A7471' },
          rare: { DEFAULT: '#2A8C95', soft: '#DDEDEE', ink: '#23717A' },
          epic: { DEFAULT: '#18506A', soft: '#DAE3E7', ink: '#18506A' },
          legendary: { DEFAULT: '#E0A410', soft: '#FAF0D9', ink: '#826819' },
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
