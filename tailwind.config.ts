import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Knowledge Guardian 2.0 · Design Tokens
        app: {
          bg: "#080B12",
          sidebar: "#0C111B",
          main: "#0A0F19",
          card: "#111927",
          hover: "#172235",
          raised: "#0E1521",
        },
        edge: {
          DEFAULT: "rgba(148,163,184,0.12)",
          strong: "rgba(148,163,184,0.20)",
        },
        accent: {
          DEFAULT: "#6366F1",
          soft: "rgba(99,102,241,0.12)",
          line: "rgba(99,102,241,0.35)",
          violet: "#8B5CF6",
        },
        ink: {
          1: "#F1F5F9",
          2: "#94A3B8",
          3: "#64748B",
        },
        state: {
          ok: "#22C55E",
          warn: "#F59E0B",
          err: "#EF4444",
        },
      },
      borderRadius: {
        panel: "16px",
        card: "12px",
        field: "9px",
        btn: "9px",
        tag: "6px",
      },
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "\"Segoe UI\"",
          "\"Microsoft YaHei\"",
          "\"PingFang SC\"",
          "\"Hiragino Sans GB\"",
          "sans-serif",
        ],
        mono: ["\"JetBrains Mono\"", "Consolas", "\"Courier New\"", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(255,255,255,0.03) inset, 0 16px 40px -28px rgba(0,0,0,0.9)",
        pop: "0 24px 70px -30px rgba(0,0,0,0.95)",
        focus: "0 0 0 3px rgba(99,102,241,0.22)",
      },
      keyframes: {
        breathe: {
          "0%, 100%": { opacity: "0.5", transform: "scale(0.97)" },
          "50%": { opacity: "0.95", transform: "scale(1.03)" },
        },
        floaty: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-4px)" },
        },
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideIn: {
          "0%": { opacity: "0", transform: "translateX(24px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        spinSlow: {
          to: { transform: "rotate(360deg)" },
        },
      },
      animation: {
        breathe: "breathe 4.5s ease-in-out infinite",
        floaty: "floaty 5s ease-in-out infinite",
        fadeUp: "fadeUp 200ms ease-out both",
        fadeIn: "fadeIn 180ms ease-out both",
        slideIn: "slideIn 220ms cubic-bezier(0.22,1,0.36,1) both",
        shimmer: "shimmer 1.6s linear infinite",
        spinSlow: "spinSlow 16s linear infinite",
      },
      transitionDuration: {
        150: "150ms",
        200: "200ms",
        250: "250ms",
      },
    },
  },
  plugins: [],
};

export default config;