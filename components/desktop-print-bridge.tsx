"use client";

import { useEffect } from "react";

type NativePrintResult = { ok: boolean; error?: string };
type DesktopPrintBridgeApi = {
  offlineOnly?: boolean;
  printCurrentPage?: (options?: { silent?: boolean; deviceName?: string }) => Promise<NativePrintResult>;
};

declare global {
  interface Window {
    rrrDesktop?: DesktopPrintBridgeApi;
  }
}

export default function DesktopPrintBridge() {
  useEffect(() => {
    const browserPrint = window.print.bind(window);
    window.print = () => {
      const bridge = window.rrrDesktop;
      if (!bridge?.offlineOnly || !bridge.printCurrentPage) {
        browserPrint();
        return;
      }

      void bridge.printCurrentPage({ silent: false }).then((result) => {
        if (!result.ok) window.alert(result.error || "تعذرت الطباعة من السيستم.");
      }).catch(() => {
        window.alert("تعذر الاتصال بخدمة الطباعة في نسخة Windows.");
      });
    };

    return () => {
      window.print = browserPrint;
    };
  }, []);

  return null;
}
