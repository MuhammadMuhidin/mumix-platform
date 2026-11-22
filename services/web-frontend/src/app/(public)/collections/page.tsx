import { connection } from 'next/server';
import { Catalog } from '@/components/catalog';
import { Navigation } from '@/components/navigation';
import { storefrontFontClasses } from '@/lib/storefront-fonts';
import { loadThemeCatalog } from '@/lib/theme-presentation';

export default async function CollectionPage() {
  await connection();
  const themes = await loadThemeCatalog();

  return (
    <>
      <Navigation current="collection" themes={themes} />
      <main className={`mumix-page mumix-collection-page ${storefrontFontClasses}`}>
        <Catalog themes={themes} />
      </main>
    </>
  );
}
