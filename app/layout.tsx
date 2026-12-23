import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./layout-fixes.css";

export const metadata: Metadata = {
  title: "السيستم | إدارة الأعمال",
  description: "نظام إدارة المبيعات والمشتريات والمخزون والخزينة، مع وضع يعمل دون اتصال.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", shortcut: "/icon.svg", apple: "/icon.svg" },
  applicationName: "السيستم"
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#10243a"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}