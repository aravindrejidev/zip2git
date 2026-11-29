import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0a0a0a",
        crimson: { DEFAULT: "#dc2626", soft: "#f87171", deep: "#7f1d1d" },
      },
      fontFamily: {
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      keyframes: {
        sheet: { from: { transform: "translateY(24px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
        toast: { from: { transform: "translateY(-12px)", opacity: "0" }, to: { transform: "none", opacity: "1" } },
        tick: { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.25" } },
      },
      animation: {
        sheet: "sheet 220ms cubic-bezier(.2,.8,.2,1)",
        toast: "toast 180ms ease-out",
        tick: "tick 900ms steps(2,end) infinite",
      },
    },
  },
  plugins: [],
};
export default config;
