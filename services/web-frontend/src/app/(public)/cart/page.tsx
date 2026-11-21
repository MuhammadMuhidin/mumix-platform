import { connection } from 'next/server';
import { Cart } from '@/components/cart';
import { Navigation } from '@/components/navigation';
import { storeContact } from '@/lib/store-contact';

export default async function CartPage() {
  await connection();
  return (
    <>
      <Navigation current="cart" />
      <main className="mumix-page mumix-cart shell">
        <h1>Keranjang</h1>
        <Cart contact={storeContact()} />
      </main>
    </>
  );
}
