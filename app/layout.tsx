import type { Metadata, Viewport } from "next";
import DesktopPrinterSettings from "@/components/desktop-printer-settings";
import "./globals.css";

export const metadata: Metadata = {
  title: "السيستم | إدارة الأعمال",
  description: "نظام إدارة المبيعات والمشتريات والمخزون والخزينة، مع وضع يعمل دون اتصال.",
  manifest: "/manifest.webmanifest",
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
      <body>
        <DesktopPrinterSettings />
        {children}
      </body>
    </html>
  );
}