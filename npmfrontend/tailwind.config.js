/** @type {import('tailwindcss').Config} */
// Style tokens for the glass-panel look (claudePlans/13). Change the look here, not per component.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "#eef2fb", // body text
          soft: "#cdd5e6",    // section headings
          muted: "#a9b3c9",   // labels
          faint: "#8e99b3",   // hints, secondary numbers
        },
        accent: {
          DEFAULT: "#6cb8ff", // primary actions, selection
          ink: "#06101f",     // text on an accent background
        },
        danger: {
          DEFAULT: "#ff7a7a",
          soft: "#ff9b9b",
        },
        pin: {
          primary: "#ff7a7a",
          boundary: "#f5c451",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["'Plain Quotes'", "'Space Grotesk'", "Inter", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
}
