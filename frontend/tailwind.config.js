/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        gov: {
          navy: "#0F294A",
          blue: "#1D4ED8",
          slate: "#F1F5F9",
        },
      },
    },
  },
  plugins: [],
};
