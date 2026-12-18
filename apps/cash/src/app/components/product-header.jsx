import Link from 'next/link';

const products = {
  cash: ['Kas', 'M3 6h18v13H3zM3 10h18M15 14h6M17 14h.01'],
  order: ['Resto', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v7h-7M17 17v4'],
  booking: ['Reservasi', 'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16m-12 5 3 3 5-5'],
  kos: ['Kos', 'M3 11 12 3l9 8v10H3zM9 21v-7h6v7'],
  laundry: ['Laundry', 'M5 3h14v18H5zM5 8h14M8 5.5h.01M11 5.5h.01M12 10a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9'],
  absen: ['Absen', 'M5 4h14v17H5zM9 3v3M15 3v3M5 8h14M8 14l3 3 5-6'],
};

/** @param {{product: keyof typeof products, homeLink?: boolean, className?: string, children?: import('react').ReactNode}} props */
export default function ProductHeader({ product, homeLink = true, className = '', children }) {
  const [name, icon] = products[product];
  const brand = (
    <>
      <span className="mumix-unified-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon}/></svg></span>
      <span className="mumix-unified-word">MUMIX <b>{name}</b></span>
    </>
  );

  return (
    <header className={className ? className + ' mumix-unified-header' : 'mumix-unified-header'} data-product={product}>
      <div className="mumix-brand-inner">
        {homeLink
          ? <Link href="/" className="mumix-unified-brand" prefetch={false}>{brand}</Link>
          : <span className="mumix-unified-brand">{brand}</span>}
        {children}
      </div>
    </header>
  );
}
