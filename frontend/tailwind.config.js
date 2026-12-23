/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        gov: {
          forest: "#0B3D2E",
          green: "#047857",
          mint: "#F3F7F5",
        },
      },
    },
  },
  plugins: [],
};
