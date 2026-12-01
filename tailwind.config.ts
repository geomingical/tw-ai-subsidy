import type { Config } from "tailwindcss";

const tone = (variable: string) => `rgb(var(${variable}) / <alpha-value>)`;

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: tone("--c-cream"),
        paper: tone("--c-paper"),
        slate: tone("--c-slate"),
        ink: tone("--c-ink"),
        muted: tone("--c-muted"),
        berry: tone("--c-berry"),
        lemon: tone("--c-lemon"),
        terra: tone("--c-terra"),
        moss: tone("--c-moss"),
        dusk: tone("--c-dusk"),
        ash: tone("--c-ash"),
        line: "rgb(var(--c-slate) / 0.16)",
        rule: "rgb(var(--c-slate) / 0.55)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "PingFang TC", "Microsoft JhengHei", "sans-serif"],
        serif: ["var(--font-serif)", "Songti TC", "serif"],
        num: ["var(--font-num)", "var(--font-sans)", "sans-serif"],
      },
      letterSpacing: {
        label: "0.14em",
      },
      maxWidth: {
        page: "72rem",
      },
    },
  },
  plugins: [],
};

export default config;
