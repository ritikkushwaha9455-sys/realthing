import type { FontKey } from '../../services/stories';

/** Original decorative stickers (simple SVG, scale cleanly). */
export const DECOR: Record<string, { label: string; svg: JSX.Element }> = {
  heart: {
    label: 'Heart',
    svg: (
      <svg viewBox="0 0 100 90">
        <path d="M50 86C20 64 4 48 4 28 4 14 15 4 28 4c9 0 17 5 22 13C55 9 63 4 72 4c13 0 24 10 24 24 0 20-16 36-46 58Z" fill="#FF3B5C" stroke="#fff" strokeWidth="5" />
      </svg>
    ),
  },
  sparkles: {
    label: 'Sparkles',
    svg: (
      <svg viewBox="0 0 100 100">
        <path d="M38 8c4 20 10 26 30 30-20 4-26 10-30 30-4-20-10-26-30-30 20-4 26-10 30-30Z" fill="#FFD43B" />
        <path d="M76 52c2 10 6 14 16 16-10 2-14 6-16 16-2-10-6-14-16-16 10-2 14-6 16-16Z" fill="#FFE98A" />
        <path d="M22 70c1.5 7 4 9.5 11 11-7 1.5-9.5 4-11 11-1.5-7-4-9.5-11-11 7-1.5 9.5-4 11-11Z" fill="#FFF3BF" />
      </svg>
    ),
  },
  star: {
    label: 'Star',
    svg: (
      <svg viewBox="0 0 100 96">
        <path d="m50 4 13 28 31 4-23 21 6 31-27-15-27 15 6-31L6 36l31-4Z" fill="#FFC53D" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    ),
  },
  arrow: {
    label: 'Arrow',
    svg: (
      <svg viewBox="0 0 120 80">
        <path d="M8 66C30 30 62 18 100 22" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
        <path d="M84 8l18 14-16 16" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  smiley: {
    label: 'Smiley',
    svg: (
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="44" fill="#FFD43B" stroke="#fff" strokeWidth="5" />
        <circle cx="35" cy="40" r="6" fill="#222" />
        <circle cx="65" cy="40" r="6" fill="#222" />
        <path d="M30 60c10 14 30 14 40 0" fill="none" stroke="#222" strokeWidth="6" strokeLinecap="round" />
      </svg>
    ),
  },
  circle: {
    label: 'Doodle circle',
    svg: (
      <svg viewBox="0 0 120 90">
        <path d="M70 10C36 4 8 22 10 46c2 24 36 36 66 32 26-4 40-22 34-40C104 18 80 8 56 12" fill="none" stroke="#FF3B5C" strokeWidth="5" strokeLinecap="round" />
      </svg>
    ),
  },
  bubble: {
    label: 'Speech bubble',
    svg: (
      <svg viewBox="0 0 120 96">
        <path d="M14 8h92a10 10 0 0 1 10 10v44a10 10 0 0 1-10 10H50L28 90l4-18H14A10 10 0 0 1 4 62V18A10 10 0 0 1 14 8Z" fill="#fff" />
        <text x="60" y="48" textAnchor="middle" fontSize="26" fontWeight="700" fontFamily="system-ui" fill="#111">hey!</text>
      </svg>
    ),
  },
  label: {
    label: 'Label',
    svg: (
      <svg viewBox="0 0 140 54">
        <rect x="3" y="3" width="134" height="48" rx="24" fill="#111" stroke="#fff" strokeWidth="4" />
        <text x="70" y="35" textAnchor="middle" fontSize="22" fontWeight="800" letterSpacing="3" fontFamily="system-ui" fill="#fff">TODAY</text>
      </svg>
    ),
  },
};

export const STICKER_EMOJIS = ['❤️', '😂', '🔥', '✨', '😍', '🎉', '💯', '🥳', '🌸', '💚'];
export const QUICK_EMOJIS = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😭', '🙏', '👏', '🔥', '❤️', '✨', '🎉', '💯', '🌸', '☕', '🎶', '📍'];

export const FONTS: Record<FontKey, { label: string; family: string; weight: number }> = {
  sans: { label: 'Classic', family: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', weight: 600 },
  serif: { label: 'Serif', family: 'Georgia, "Times New Roman", serif', weight: 500 },
  mono: { label: 'Typewriter', family: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', weight: 500 },
  rounded: { label: 'Rounded', family: '"Arial Rounded MT Bold", "Nunito", "Varela Round", system-ui, sans-serif', weight: 700 },
  bold: { label: 'Strong', family: '"Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif', weight: 900 },
};

export const COLORS = ['#FFFFFF', '#111111', '#FF3B5C', '#FF8A00', '#FFD43B', '#2BD67B', '#1D9BF0', '#7C5CFF'];
export const BACKGROUNDS = ['#111111', '#2B2B2B', '#3D2C8D', '#0F5257', '#7A1F3D', '#B5651D', '#1D9BF0', '#F2F2F2'];
