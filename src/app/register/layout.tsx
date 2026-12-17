import type { Metadata } from "next";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://her-scout.vercel.app"),
  title: "Invitación a SPONDA · Activa tu acceso de Scout",
  description:
    "Plataforma de Scouting e Inteligencia de Fútbol Femenino. Activa tu cuenta personal y elige tu contraseña para acceder.",
  openGraph: {
    title: "Invitación a SPONDA · Acceso de Scout",
    description:
      "Has sido invitado a SPONDA (Elite Women's Football Intelligence). Pulsa para activar tu cuenta personal.",
    type: "website",
    siteName: "SPONDA",
    images: [
      {
        url: "/logo1.png",
        width: 720,
        height: 405,
        alt: "SPONDA · Women's Football Intelligence",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Invitación a SPONDA · Acceso de Scout",
    description:
      "Has sido invitado a SPONDA (Elite Women's Football Intelligence). Pulsa para activar tu cuenta personal.",
    images: ["/logo1.png"],
  },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
