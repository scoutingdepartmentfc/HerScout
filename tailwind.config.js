/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        navy: {
          950: "#070707",
          900: "#0C0C0C",
          850: "#131312",
          800: "#1C1C1B",
          700: "#232321",
          600: "#2E2E2C",
        },
        pitch: {
          500: "#232321",
          400: "#2E2E2C",
        },
        // Scale colours are editable per organisation (Settings → Appearance): CSS variables set at load
        score: {
          purple: "var(--s-90)",
          mint: "var(--s-80)",
          green: "var(--s-72)",
          amber: "var(--s-60)",
          white: "var(--s-00)",
        },
      },
      fontFamily: {
        sans: ["var(--font-text)", "system-ui", "sans-serif"],
        display: ["var(--font-head)", "Arial Narrow", "sans-serif"],
        num: ["var(--font-num)", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [
    // Player profile "fit to screen" canvas (tablet/desktop): the page is laid out on a fixed design
    // canvas and scaled with CSS zoom, so viewport breakpoints don't apply inside it — use fit:/land: instead.
    function ({ addVariant }) {
      addVariant("fit", ".profile-fit &");
      addVariant("land", ".profile-fit-land &");
    },
  ],
};

