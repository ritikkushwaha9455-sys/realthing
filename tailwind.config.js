import forms from '@tailwindcss/forms';

// Apple-inspired system font stack: SF Pro on Apple devices, Segoe UI on Windows, and Inter
// (bundled, the closest open font to SF) everywhere else, including the Android app.
const systemStack = ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"SF Pro Display"', '"Segoe UI"', '"Inter Variable"', 'Inter', 'sans-serif'];

/** Layout and type tokens from the Google Stitch export; colours are a clean black & white palette. */
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // Hover styles only on devices that can hover, so taps on phones don't leave buttons "stuck" highlighted.
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Black & white, Threads-style. The actual values are CSS variables in src/index.css
        // (light + dark). Red is used only for likes and unread counts.
        primary: 'rgb(var(--c-primary) / <alpha-value>)',
        'on-primary': 'rgb(var(--c-on-primary) / <alpha-value>)',
        accent: 'rgb(var(--c-accent) / <alpha-value>)',
        'on-accent': 'rgb(var(--c-on-accent) / <alpha-value>)',
        'brand-crimson': 'rgb(var(--c-brand-crimson) / <alpha-value>)',
        'brand-pink': 'rgb(var(--c-brand-pink) / <alpha-value>)',
        'on-brand-pink': 'rgb(var(--c-on-brand-pink) / <alpha-value>)',
        'on-brand-pink-muted': 'rgb(var(--c-on-brand-pink-muted) / <alpha-value>)',
        'brand-lime': 'rgb(var(--c-brand-lime) / <alpha-value>)',
        'on-brand-lime': 'rgb(var(--c-on-brand-lime) / <alpha-value>)',
        like: 'rgb(var(--c-like) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        'on-surface': 'rgb(var(--c-on-surface) / <alpha-value>)',
        'surface-secondary': 'rgb(var(--c-surface-secondary) / <alpha-value>)',
        'surface-container-low': 'rgb(var(--c-surface-container-low) / <alpha-value>)',
        'surface-container': 'rgb(var(--c-surface-container) / <alpha-value>)',
        'on-surface-variant': 'rgb(var(--c-on-surface-variant) / <alpha-value>)',
        outline: 'rgb(var(--c-outline) / <alpha-value>)',
        'outline-variant': 'rgb(var(--c-outline-variant) / <alpha-value>)',
        error: 'rgb(var(--c-error) / <alpha-value>)',
        'on-error': 'rgb(var(--c-on-error) / <alpha-value>)',
        success: 'rgb(var(--c-success) / <alpha-value>)',
        'on-success': 'rgb(var(--c-on-success) / <alpha-value>)',
      },
      borderRadius: {
        sm: '8px',
        DEFAULT: '12px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        full: '9999px',
      },
      spacing: {
        xs: '4px',
        sm: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        '2xl': '48px',
        section: '48px',
        'page-margin': '24px',
      },
      fontFamily: {
        display: systemStack,
        headline: systemStack,
        title: systemStack,
        body: systemStack,
        label: systemStack,
        sans: systemStack,
      },
      fontSize: {
        'display-lg': ['48px', { lineHeight: '52px', letterSpacing: '-1.2px', fontWeight: '700' }],
        'display-lg-mobile': ['32px', { lineHeight: '36px', letterSpacing: '-0.8px', fontWeight: '700' }],
        'headline-lg': ['36px', { lineHeight: '42px', letterSpacing: '-0.75px', fontWeight: '700' }],
        'headline-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'headline-md': ['24px', { lineHeight: '30px', letterSpacing: '-0.4px', fontWeight: '700' }],
        'title-lg': ['20px', { lineHeight: '26px', letterSpacing: '-0.3px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '22px', letterSpacing: '-0.2px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '24px', letterSpacing: '-0.1px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '400' }],
        'body-sm': ['13px', { lineHeight: '18px', letterSpacing: '0px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '-0.1px', fontWeight: '600' }],
        'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.2px', fontWeight: '600' }],
        'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.6px', fontWeight: '600' }],
      },
      transitionDuration: {
        'state-change': '150ms',
        'surface-enter': '280ms',
        'surface-exit': '180ms',
      },
      transitionTimingFunction: {
        'state-change': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-enter': 'cubic-bezier(0.16, 1, 0.3, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
      },
      keyframes: {
        'surface-in': {
          from: { opacity: '0', transform: 'translateY(8px) scale(0.98)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        // iOS-style sheet: slides up from the bottom edge.
        'sheet-in': {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'translateY(0)' },
        },
      },
      animation: {
        'surface-in': 'surface-in 280ms cubic-bezier(0.16, 1, 0.3, 1)',
        'sheet-in': 'sheet-in 420ms cubic-bezier(0.32, 0.72, 0, 1)',
      },
    },
  },
  plugins: [forms],
};
