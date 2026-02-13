/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,tsx,jsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['DM Sans', 'system-ui', 'sans-serif'],
        display: ['Space Grotesk', 'system-ui', 'sans-serif'],
      },
      colors: {
        brutal: {
          yellow: '#FFE600',
          pink: '#FF006E',
          blue: '#00B4D8',
          green: '#00C896',
          black: '#0A0A0A',
          white: '#FFFFFF',
          cream: '#FAF9F6',
          gray: '#E8E6E3',
        }
      },
      boxShadow: {
        'brutal': '3px 3px 0px 0px rgba(10,10,10,1)',
        'brutal-lg': '6px 6px 0px 0px rgba(10,10,10,1)',
        'brutal-sm': '2px 2px 0px 0px rgba(10,10,10,1)',
        'brutal-nested': 'inset 2px 2px 0px 0px rgba(10,10,10,0.15)',
      },
      borderWidth: {
        '3': '3px',
      }
    },
  },
  plugins: [],
}
