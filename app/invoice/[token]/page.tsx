"use client";
import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/shop-data";

type Invoice = {
  storeName: string; code: string; date: string; total: number; discount: number;
  customer: string; currencyCode?: string;
  lines: Array<{ name: string; quantity: number; price: number }>;
};

export default function SharedInvoice({ params }: { params: Promise<{ token: string }> }) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const money = (value: number) => formatMoney(value, invoice?.currencyCode || "EGP");

  useEffect(() => {
    let live = true;
    void params.then(({ token }) =>
      fetch("/api/invoice/" + encodeURIComponent(token))
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "تعذر تحميل الفاتورة");
          return data.invoice;
        })
        .then((value) => { if (live) setInvoice(value); })
        .catch((reason) => { if (live) setError(reason.message); })
    );
    return () => { live = false; };
  }, [params]);

  if (error) return <main dir="rtl" style={{ padding: 32, textAlign: "center" }}>{error}</main>;
  if (!invoice) return <main dir="rtl" style={{ padding: 32, textAlign: "center" }}>جارٍ تحميل الفاتورة...</main>;

  return (
    <main className="shared-invoice-page" dir="rtl">
      <header className="shared-invoice-header">
        <div><h1>{invoice.storeName}</h1><h2>فاتورة</h2></div>
        <button className="shared-invoice-print-button" onClick={() => window.print()}>طباعة / حفظ PDF</button>
      </header>
      <section className="shared-invoice-meta">
        <div><b>رقم الفاتورة</b><span dir="ltr">{invoice.code}</span></div>
        <div><b>التاريخ</b><span>{invoice.date}</span></div>
        <div><b>العميل</b><span>{invoice.customer || "عميل نقدي"}</span></div>
      </section>
      <table className="shared-invoice-table">
        <thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
        <tbody>{invoice.lines.map((line, index) => (
          <tr key={index}><td>{index + 1}</td><td>{line.name}</td><td>{line.quantity}</td><td>{money(line.price)}</td><td>{money(line.price * line.quantity)}</td></tr>
        ))}</tbody>
      </table>
      <section className="shared-invoice-totals">
        <div><span>الخصم</span><b>{money(invoice.discount)}</b></div>
        <div><strong>الإجمالي</strong><strong>{money(invoice.total)}</strong></div>
      </section>
      <style>{`
        .shared-invoice-page { max-width:760px; margin:32px auto; padding:24px; background:#fff; color:#111; border:1px solid #ddd; border-radius:12px; font-family:Arial,sans-serif; }
        .shared-invoice-header { display:flex; align-items:center; justify-content:space-between; gap:20px; padding-bottom:16px; border-bottom:2px solid #222; }
        .shared-invoice-header h1,.shared-invoice-header h2 { margin:4px 0; }
        .shared-invoice-print-button { padding:10px 18px; cursor:pointer; }
        .shared-invoice-meta { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; padding:18px 0; }
        .shared-invoice-meta > div { display:grid; gap:6px; min-width:0; }
        .shared-invoice-meta span { overflow-wrap:anywhere; }
        .shared-invoice-table { width:100%; border-collapse:collapse; }
        .shared-invoice-table th,.shared-invoice-table td { padding:9px 7px; border:1px solid #ddd; text-align:right; }
        .shared-invoice-totals { width:min(320px,100%); margin:18px 0 0 auto; }
        .shared-invoice-totals > div { display:flex; justify-content:space-between; gap:16px; padding:8px; border-bottom:1px solid #ddd; }
        @media(max-width:560px) { .shared-invoice-page { margin:10px; padding:14px; } .shared-invoice-meta { grid-template-columns:1fr; } .shared-invoice-header { align-items:flex-start; flex-direction:column; } }
        @media print {
          body * { visibility:hidden !important; }
          .shared-invoice-page,.shared-invoice-page * { visibility:visible !important; }
          .shared-invoice-page { position:absolute !important; inset:0 !important; width:100% !important; max-width:none !important; margin:0 !important; padding:12mm !important; border:0 !important; border-radius:0 !important; }
          .shared-invoice-print-button { display:none !important; }
          @page { margin:0; }
        }
      `}</style>
    </main>
  );
}
