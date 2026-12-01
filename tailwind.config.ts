import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#f4f0e6",
        card: "#fffdf8",
        ink: "#1c1917",
        muted: "#57534e",
        line: "#e6dcc8",
        seal: "#8f2d2d",
        pine: "#1d6b56",
        amber: "#8a5a12",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", "sans-serif"],
        serif: ["var(--font-serif)", "Iowan Old Style", "Songti TC", "Noto Serif TC", "serif"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(28, 25, 23, 0.04), 0 12px 32px rgba(88, 64, 28, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
