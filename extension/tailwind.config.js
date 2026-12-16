const v = (name) => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./*.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { bg: v("bg"), raised: v("raised"), ink: v("ink"), muted: v("muted"), line: v("line"), track: v("track"), ember: v("ember"), "ember-text": v("ember-text"), "ember-ink": v("ember-ink") },
      fontFamily: { sans: ['"Montserrat Variable"', "system-ui", "sans-serif"] },
      fontSize: { xs: ["12px", "16px"], sm: ["13.5px", "19px"], base: ["15px", "20px"], lg: ["18px", "22px"], hero: ["25px", "27px"] },
      transitionTimingFunction: { out: "cubic-bezier(.16,1,.3,1)" },
    },
  },
};
