/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        /*
         * "Field Notes" — a two-ink risograph palette.
         *
         * Coral drives actions, teal is reserved exclusively for verification
         * (nothing else on the site is teal, so a teal mark always means
         * "a senior checked this"), and mustard marks a unit that holds
         * material but has not been verified. Danger is deliberately rendered
         * as an outline rather than a solid fill, because a solid crimson
         * button would read as a near-twin of the coral primary.
         */
        ink: {
          DEFAULT: 'rgb(var(--ink) / <alpha-value>)',
          muted: 'rgb(var(--ink-muted) / <alpha-value>)',
          faint: 'rgb(var(--ink-faint) / <alpha-value>)',
        },
        surface: {
          DEFAULT: 'rgb(var(--surface) / <alpha-value>)',
          raised: 'rgb(var(--surface-raised) / <alpha-value>)',
          sunken: 'rgb(var(--surface-sunken) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'rgb(var(--line) / <alpha-value>)',
          strong: 'rgb(var(--line-strong) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          soft: 'rgb(var(--accent-soft) / <alpha-value>)',
          contrast: 'rgb(var(--accent-contrast) / <alpha-value>)',
        },
        verified: {
          DEFAULT: 'rgb(var(--verified) / <alpha-value>)',
          soft: 'rgb(var(--verified-soft) / <alpha-value>)',
          contrast: 'rgb(var(--verified-contrast) / <alpha-value>)',
        },
        /* A unit that holds material but carries no verified badge. */
        partial: {
          DEFAULT: 'rgb(var(--partial) / <alpha-value>)',
          contrast: 'rgb(var(--partial-contrast) / <alpha-value>)',
        },
        warn: {
          DEFAULT: 'rgb(var(--warn) / <alpha-value>)',
          soft: 'rgb(var(--warn-soft) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--danger) / <alpha-value>)',
          soft: 'rgb(var(--danger-soft) / <alpha-value>)',
          contrast: 'rgb(var(--danger-contrast) / <alpha-value>)',
        },
      },
      fontFamily: {
        /*
         * Bundled through @fontsource-variable and served from the app's own
         * origin, so the Content-Security-Policy stays at 'self' with no font
         * host and the app still works with no internet connection.
         */
        sans: ['"Bricolage Grotesque Variable"', 'system-ui', '-apple-system', 'Segoe UI', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.04em' }],
        xs: ['0.75rem', { lineHeight: '1.125rem' }],
        sm: ['0.8125rem', { lineHeight: '1.3rem' }],
        base: ['0.9375rem', { lineHeight: '1.55rem' }],
        lg: ['1.0625rem', { lineHeight: '1.6rem', letterSpacing: '-0.012em' }],
        xl: ['1.3125rem', { lineHeight: '1.7rem', letterSpacing: '-0.022em' }],
        '2xl': ['1.625rem', { lineHeight: '1.95rem', letterSpacing: '-0.03em' }],
        '3xl': ['2.125rem', { lineHeight: '2.3rem', letterSpacing: '-0.034em' }],
        '4xl': ['2.75rem', { lineHeight: '2.85rem', letterSpacing: '-0.038em' }],
      },
      spacing: { 18: '4.5rem', 68: '17rem', 88: '22rem' },
      borderRadius: {
        /*
         * Near-square by design. The old scale is kept under the same names so
         * the ~85 existing `rounded-*` usages across the pages pick this up
         * without each one being edited; `full` is untouched for avatars and dots.
         */
        none: '0px',
        sm: '1px',
        DEFAULT: '2px',
        md: '2px',
        lg: '2px',
        xl: '3px',
        '2xl': '3px',
        '3xl': '4px',
      },
      borderWidth: { DEFAULT: '1px', 1.5: '1.5px' },
      boxShadow: {
        /* Hard offset shadows, as a second ink pass slightly out of register. */
        card: '3px 3px 0 0 rgb(var(--shadow))',
        raised: '5px 5px 0 0 rgb(var(--shadow))',
        pop: '6px 6px 0 0 rgb(var(--shadow))',
        /* Used on the hovered state of a card that is a link. */
        lifted: '7px 7px 0 0 rgb(var(--shadow))',
        /* An accent-coloured register shift, for the one card being featured. */
        accent: '5px 5px 0 0 rgb(var(--accent))',
        verified: '5px 5px 0 0 rgb(var(--verified))',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-in': 'fade-in 140ms ease-out',
        'slide-up': 'slide-up 180ms ease-out',
      },
    },
  },
  plugins: [],
};
