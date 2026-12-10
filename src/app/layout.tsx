import type { Metadata } from "next";
import "./globals.css";
import { Big_Shoulders_Display, Unbounded, Space_Mono, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/context/ThemeContext";
import { ScoreModeProvider } from "@/context/ScoreModeContext";
import { AppShell } from "@/components/layout/AppShell";

const headFont = Big_Shoulders_Display({
  subsets: ["latin"],
  weight: ["800"],
  variable: "--font-head",
});

const numFont = Unbounded({
  subsets: ["latin"],
  weight: ["300", "500", "700", "900"],
  variable: "--font-num",
});

const monoFont = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-mono",
});

const textFont = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-text",
});

export const metadata: Metadata = {
  title: "SPONDA | Premium Women's Football Scouting & Intelligence",
  description: "Multi-tenant scouting and player intelligence platform for professional football clubs.",
  icons: {
    icon: [
      { url: "/logo1.png", type: "image/png" },
    ],
    shortcut: "/logo1.png",
    apple: [
      { url: "/logo1.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark ${headFont.variable} ${numFont.variable} ${monoFont.variable} ${textFont.variable}`}
    >
      <body className="bg-[var(--bg)] text-[var(--text)]">
        <ThemeProvider>
          <ScoreModeProvider>
            <AppShell>{children}</AppShell>
          </ScoreModeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

