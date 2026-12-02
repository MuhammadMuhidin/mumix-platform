import type { ReactNode } from "react";

export function ReceiptPair({ label, value, total = false }: { label: string; value: ReactNode; total?: boolean }) {
  return <div className={"order-receipt-pair" + (total ? " order-receipt-total" : "")}><dt>{label}</dt><dd>{value}</dd></div>;
}

export function ReceiptLine({ children, amount }: { children: ReactNode; amount?: string }) {
  return <div className="order-receipt-line"><div className="order-receipt-item">{children}</div>{amount !== undefined && <strong className="order-receipt-amount">{amount}</strong>}</div>;
}
