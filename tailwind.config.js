/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'] },
  theme: {
    extend: {
      colors: {
        // ── Ink: the dark optical body (AI cockpit, chrome, overlays)
        ink: {
          950: '#07080A',
          900: '#0B0C0F',
          850: '#101216',
          800: '#15171C',
          750: '#1B1E24',
          700: '#23262D',
          600: '#2D3139',
        },
        // ── Fog: text on ink
        fog: {
          50: '#F4F5F7',
          300: '#BDC2CA',
          200: '#CDD1D7',
          400: '#AEB4BE',
          500: '#8D96A3',
          600: '#78818D',
        },
        // ── Paper: the warm drafting canvas
        paper: {
          50: '#FBFAF8',
          100: '#F5F4F0',
          200: '#EDEBE6',
          300: '#E3E1DB',
          400: '#CFCCC4',
        },
        // ── Graphite: text on paper
        graphite: {
          900: '#0F1113',
          700: '#2B2F34',
          500: '#5B6168',
          400: '#626874',
          300: '#B3B7BC',
        },
        // ── Signal: the single optical red (used sparingly)
        signal: {
          DEFAULT: '#E5322D',
          soft: '#FF5B52',
          deep: '#B4231F',
        },
        ok: { DEFAULT: '#15803D', soft: '#22A55A' },
        warn: { DEFAULT: '#C26A0A', soft: '#E8920F' },
        steel: { DEFAULT: '#2F6FED', soft: '#5B8CF5' },
      },
      fontFamily: {
        sans: [
          '"Geist Variable"',
          '"Workbench Noto SC"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          '"Noto Sans CJK SC"',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: [
          '"Geist Mono Variable"',
          '"SF Mono"',
          'ui-monospace',
          'Menlo',
          'Consolas',
          'monospace',
        ],
      },
      fontSize: {
        '2xs': ['10px', { lineHeight: '14px' }],
      },
      borderRadius: {
        xl2: '14px',
        xl3: '18px',
      },
      boxShadow: {
        card: '0 0 0 1px rgba(15,17,19,0.06), 0 1px 2px rgba(15,17,19,0.04), 0 8px 24px -12px rgba(15,17,19,0.12)',
        'card-hover':
          '0 0 0 1px rgba(15,17,19,0.08), 0 2px 4px rgba(15,17,19,0.05), 0 14px 32px -14px rgba(15,17,19,0.18)',
        float:
          '0 0 0 1px rgba(15,17,19,0.06), 0 2px 6px rgba(15,17,19,0.05), 0 28px 56px -20px rgba(15,17,19,0.28)',
        thumb: '0 0 0 0.5px rgba(15,17,19,0.10), 0 1px 2px rgba(15,17,19,0.12), 0 3px 8px rgba(15,17,19,0.08)',
        'ink-raised': '0 0 0 1px rgba(255,255,255,0.06), inset 0 1px 0 0 rgba(255,255,255,0.05), 0 8px 24px -12px rgba(0,0,0,0.6)',
        'ink-inset': 'inset 0 1px 2px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.05)',
        'ink-float': '0 0 0 1px rgba(255,255,255,0.08), 0 24px 64px -16px rgba(0,0,0,0.75)',
        'signal-ring': '0 0 0 3px rgba(229,50,45,0.16)',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        'iris-breathe': {
          '0%, 100%': { opacity: '0.65', transform: 'scale(1)' },
          '50%': { opacity: '0.15', transform: 'scale(1.65)' },
        },
        'iris-radar': {
          '0%': { opacity: '0.75', transform: 'scale(0.85)' },
          '75%, 100%': { opacity: '0', transform: 'scale(2.85)' },
        },
        'slow-spin': {
          to: { transform: 'rotate(360deg)' },
        },
        'reverse-spin': {
          to: { transform: 'rotate(-360deg)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'iris-breathe': 'iris-breathe 2.6s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'iris-radar': 'iris-radar 2.6s cubic-bezier(0.16, 1, 0.3, 1) infinite',
        'slow-spin': 'slow-spin 9s linear infinite',
        'ambient-spin': 'slow-spin 20s linear infinite',
        'reverse-spin': 'reverse-spin 14s linear infinite',
        shimmer: 'shimmer 2.4s linear infinite',
      },
    },
  },
  plugins: [],
};
