/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Fraunces"', '"Instrument Serif"', 'Georgia', 'serif'],
        display: ['"Instrument Serif"', '"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        paper: 'var(--bg-paper)',
        surface: 'var(--bg-surface)',
        recessed: 'var(--bg-recessed)',
        ink: 'var(--ink-primary)',
        muted: 'var(--ink-muted)',
        brass: 'var(--accent-brass)',
        exact: 'var(--status-exact)',
        partial: 'var(--status-partial)',
      },
      borderColor: {
        hairline: 'var(--border-hairline)',
        strong: 'var(--border-strong)',
      },
    },
  },
  plugins: [],
};
