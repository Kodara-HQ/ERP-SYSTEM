/** @type {import('tailwindcss').Config} */
/*
 * Design system taken from the DataPulse-style SaaS analytics reference:
 * Poppins headings, Open Sans text, a blue-to-violet brand gradient, green calls to action,
 * slate text on white rounded cards over a soft blue-grey canvas.
 *
 * The older token names (pine, navy, cream, khaki, olive, ink, line, canvas) are kept so every
 * existing page picks up the new look; they now mean primary, heading, tint, soft, muted, text,
 * border and page background.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          blue: '#0080FF',
          violet: '#8B00FF',
          green: '#22C55E',
          'green-dark': '#16A34A',
        },
        pine: '#0A6CDB',
        navy: '#0F172A',
        ink: '#0F172A',
        cream: '#EEF5FF',
        khaki: '#DBE6F6',
        olive: '#64748B',
        brass: '#8B00FF',
        canvas: '#F5F8FC',
        line: '#E4EAF2',
      },
      fontFamily: {
        sans: ['"Open Sans"', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['Poppins', '"Open Sans"', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.05)',
        lift: '0 12px 40px rgba(15, 23, 42, 0.10)',
        glow: '0 10px 30px rgba(0, 128, 255, 0.25)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #0080FF, #8B00FF)',
      },
    },
  },
  plugins: [],
};
