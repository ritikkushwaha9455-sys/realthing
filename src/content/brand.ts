// Decorative photos from the Google Stitch design.
// The site first loads the copies in /public/images (run `npm run images` once to download them),
// and falls back to the original Stitch links if a copy is missing. If both fail, a pink tile shows.
export const BRAND_IMAGES = {
  cafeTable: {
    src: '/images/stitch-cafe-table.jpg',
    fallback:
      'https://lh3.googleusercontent.com/aida/ALJJyrCPOibXQ04j1nPnmpw7dCucgvpQkNA4G5EVeJoShKJVz58lOpvx-MDSwAmXDSY0lf-HAx8mwfZ1O3v0mte3jgdlqr5l3RHgCgQ95ABHKiywLWeWGUoPnOy08RFM95SvayzoI70T5q-xkqO9Xc4LiH8xpN9cQzHtOUWpYb64yvC5fV01pwh7JEJmI2rXE_AP4rsJVYZXpvPraiwkBLb8wLM4b9P2G_7uwuR7zmYkwDKwwQVEeA',
  },
  studioPortrait: {
    src: '/images/stitch-studio-portrait.jpg',
    fallback:
      'https://lh3.googleusercontent.com/aida/ALJJyrBvwT2r09vjmI4FKl6Hz6j2MvIguOT9ofHOiIT89FlzZJR-T9ogpR4hm4Cfj9LY24PnHoi2JJAPlbFLeDCMAtdMtgZ1KQ66_Pd0MZvMexFtyxomY1ghloRZtkAXP8QnOXvpfoC0m6RsumIsUsreNiLyYnbpicg24b-Mka1qapxkzY2ZNRf_nn4XXlkd6Cm_f42hygNoTRoGyCu4cFbGqi-QTAbS-eQ07-OZuR5XjXn1L22SPUhnFQ',
  },
} as const;
