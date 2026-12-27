/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0d1b2a',
        paper: '#f5f6f8',
        teal: { 50: '#e9f6f3', 100: '#d1ede6', 500: '#198b78', 600: '#137664', 700: '#105f52' },
        amber: { 50: '#fff6e5', 100: '#fce8bf', 500: '#d99a27' }
      },
      boxShadow: { card: '0 8px 30px rgba(13, 27, 42, .045)' },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'], display: ['Manrope', 'Inter', 'sans-serif'] }
    }
  },
  plugins: []
}
