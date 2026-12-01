import forms from '@tailwindcss/forms';

// Apple-inspired system font stack (SF Pro on Apple devices, Segoe UI on Windows).
const systemStack = ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"Segoe UI"', 'sans-serif'];

/** Design tokens taken 1:1 from the Google Stitch export. */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#1D1D1F',
        'on-primary': '#FFFFFF',
        accent: '#9E0B32',
        'on-accent': '#FFFFFF',
        'brand-crimson': '#DF1348',
        'brand-pink': '#FFD6EA',
        'on-brand-pink': '#1D1D1F',
        'on-brand-pink-muted': '#432837',
        'brand-lime': '#D9F93D',
        'on-brand-lime': '#1D1D1F',
        surface: '#FFFFFF',
        'on-surface': '#1D1D1F',
        'surface-secondary': '#F5F5F7',
        'surface-container-low': '#FAFAFC',
        'surface-container': '#F5F5F7',
        'on-surface-variant': '#6E6E73',
        outline: '#D2D2D7',
        'outline-variant': '#E5E5EA',
        error: '#BA1A1A',
        'on-error': '#FFFFFF',
        success: '#166534',
        'on-success': '#FFFFFF',
      },
      borderRadius: {
        sm: '8px',
        DEFAULT: '12px',
        md: '16px',
        lg: '20px',
        xl: '28px',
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
