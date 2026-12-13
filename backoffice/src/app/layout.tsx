import type { Metadata } from "next";
import { Roboto } from "next/font/google";
import { NotificationProvider } from "@/components/ui/notifications";
import "./globals.css";

const roboto = Roboto({ variable: "--font-roboto", subsets: ["latin"], weight: ["400", "500", "700"] });

export const metadata: Metadata = {
  title: { default: "Expertises Services Holding · Back-office", template: "%s · Back-office Expertises Services Holding" },
  description: "Espace d’administration d’Expertises Services Holding",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${roboto.variable} h-full`}>
      <body className="min-h-full"><NotificationProvider>{children}</NotificationProvider></body>
    </html>
  );
}
