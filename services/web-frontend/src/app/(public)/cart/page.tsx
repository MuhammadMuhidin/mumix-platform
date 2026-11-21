import { connection } from 'next/server';
import { Cart } from '@/components/cart';
import { Navigation } from '@/components/navigation';
import { themeCatalog } from '@/themes';

export default async function CartPage() {
  await connection();
  const phone = process.env.ADMIN_WA;
  return (
    <>
      <Navigation />
      <main className="shell narrow">
        <h1>Keranjang</h1>
        <Cart themes={themeCatalog} phone={phone && /^[1-9]\d{6,14}$/.test(phone) ? phone : undefined} />
      </main>
    </>
  );
}
