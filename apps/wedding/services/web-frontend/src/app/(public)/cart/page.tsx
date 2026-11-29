import { connection } from 'next/server';
import { Cart } from '@/components/cart';
import { Navigation } from '@/components/navigation';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import { storeContact } from '@/lib/store-contact';
import { loadThemeCatalog } from '@/lib/theme-presentation';

export default async function CartPage() {
  await connection();
  const themes = await loadThemeCatalog();
  return (
    <>
      <Navigation current="cart" themes={themes} />
      <main className={`mumix-page mumix-cart shell ${storefrontFontClasses}`}>
        <h1>Keranjang</h1>
        <Cart contact={storeContact()} themes={themes} />
      </main>
    </>
  );
}
