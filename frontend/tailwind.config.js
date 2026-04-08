/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Paleta PBX — dark navy corporate
        navy: {
          900: '#0a1120',
          800: '#0d1724',
          700: '#111f30',
          600: '#162438',
          500: '#1d3045',
        },
        brand: {
          DEFAULT: '#00a3ff',
          dark:    '#0085cc',
          light:   '#33b5ff',
        },
        accent: {
          DEFAULT: '#f9430a',
          light:   '#ff6535',
        },
        success: '#00c896',
        warning: '#f59e0b',
        danger:  '#ef4444',
      },
      fontFamily: {
        sans:    ['DM Sans', 'sans-serif'],
        display: ['Rajdhani', 'sans-serif'],
      },
      animation: {
        'fade-in':    'fadeIn .2s ease-out',
        'slide-down': 'slideDown .2s ease-out',
        'pulse-dot':  'pulseDot 2s infinite',
      },
      keyframes: {
        fadeIn:    { from: { opacity: '0' },               to: { opacity: '1' } },
        slideDown: { from: { transform: 'translateY(-8px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
        pulseDot:  { '0%,100%': { opacity: '1' }, '50%': { opacity: '.4' } },
      }
    }
  },
  plugins: [
    require('@tailwindcss/forms')
  ]
}
