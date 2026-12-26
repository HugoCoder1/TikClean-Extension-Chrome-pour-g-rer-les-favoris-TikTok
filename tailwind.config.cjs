/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./popup.html",
    "./options.html",
    "./src/**/*.{ts,vue}"
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#fff1f3",
          100: "#ffe0e6",
          200: "#ffc5d1",
          300: "#ff99ae",
          400: "#ff5c7f",
          500: "#fe2c55",
          600: "#e61945",
          700: "#c20f38",
          800: "#a11033",
          900: "#881230"
        },
        surface: {
          light: "#ffffff",
          muted: "#f4f5f7",
          dark: "#121317",
          darkElevated: "#1b1d24"
        }
      },
      boxShadow: {
        floating: "0 14px 40px -10px rgba(0, 0, 0, 0.35), 0 2px 10px -2px rgba(0, 0, 0, 0.18)"
      },
      keyframes: {
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" }
        },
        "scale-in": {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" }
        }
      },
      animation: {
        "fade-in": "fade-in 180ms ease-out",
        "scale-in": "scale-in 160ms ease-out"
      }
    }
  },
  plugins: []
};
