/** @type {import('tailwindcss').Config} */
import colors from "tailwindcss/colors";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Keep the legacy slate scale within the monochrome grey foundation.
        slate: colors.neutral,
        // Neutral near-black / charcoal / grey foundation.
        ink: {
          975: "#0a0a0b",
          950: "#0f0f11",
          900: "#161618",
          850: "#1b1b1e",
          800: "#232327",
          700: "#2d2d32",
          600: "#3d3d44",
          500: "#55555e",
        },
        // Monochrome accent: white/grey hierarchy for all non-semantic UI.
        accent: {
          50: "#ffffff",
          100: "#f4f4f5",
          200: "#e4e4e7",
          300: "#d4d4d8",
          400: "#e4e4e7",
          500: "#d4d4d8",
          600: "#a1a1aa",
        },
        // Semantic colours only: green = success, amber = warning, red = critical.
        positive: {
          300: "#86efac",
          400: "#4ade80",
          500: "#22c55e",
          600: "#16a34a",
        },
        caution: {
          300: "#fcd34d",
          400: "#fbbf24",
          500: "#f59e0b",
          600: "#d97706",
        },
        critical: {
          300: "#fca5a5",
          400: "#f87171",
          500: "#ef4444",
          600: "#dc2626",
        },
      },
      borderRadius: {
        lg: "0.5rem",
        xl: "0.5rem",
        "2xl": "0.625rem",
      },
      fontFamily: {
        sans: [
          "Open Sans",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
        mono: ["JetBrains Mono", "SFMono-Regular", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(0,0,0,0.35)",
        popover: "0 14px 36px -16px rgba(0,0,0,0.8)",
        glow: "none",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.22s ease-out both",
        shimmer: "shimmer 1.6s infinite",
        "pulse-soft": "pulse-soft 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
