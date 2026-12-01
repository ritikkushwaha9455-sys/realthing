import forms from '@tailwindcss/forms';

// Apple-inspired system font stack (SF Pro on Apple devices, Segoe UI on Windows).
const systemStack = ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"Segoe UI"', 'sans-serif'];

/** Layout and type tokens from the Google Stitch export; colours are a clean black & white palette. */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Monochrome, Threads-style. Red is used only for likes and unread counts.
        primary: '#000000',
        'on-primary': '#FFFFFF',
        accent: '#000000',
        'on-accent': '#FFFFFF',
        'brand-crimson': '#E11D48',
        'brand-pink': '#F2F2F2',
        'on-brand-pink': '#000000',
        'on-brand-pink-muted': '#5C5C5C',
        'brand-lime': '#000000',
        'on-brand-lime': '#FFFFFF',
        like: '#FF3040',
        surface: '#FFFFFF',
        'on-surface': '#000000',
        'surface-secondary': '#F5F5F5',
        'surface-container-low': '#FAFAFA',
        'surface-container': '#F5F5F5',
        'on-surface-variant': '#6B6B6B',
        outline: '#D4D4D4',
        'outline-variant': '#E5E5E5',
        error: '#BA1A1A',
        'on-error': '#FFFFFF',
        success: '#166534',
        'on-success': '#FFFFFF',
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
      },
      animation: {
        'surface-in': 'surface-in 280ms cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [forms],
};
