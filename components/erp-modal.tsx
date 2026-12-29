"use client";

import { useEffect, type ReactNode } from "react";

type Props = {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  extraWide?: boolean;
};

export default function ErpModal({ title, description, onClose, children, wide = false, extraWide = false }: Props) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="rrr-invoice-overlay erp-standard-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={"rrr-invoice-modal erp-standard-modal" + (wide ? " wide" : "") + (extraWide ? " extra-wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="rrr-invoice-modal-head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="rrr-invoice-close" aria-label="إغلاق" onClick={onClose}>×</button>
        </header>
        <div className="erp-standard-modal-body">{children}</div>
      </section>
    </div>
  );
}
