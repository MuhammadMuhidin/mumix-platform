import { connection } from 'next/server';
import { Navigation } from '@/components/navigation';
import { HomeLanding } from '@/components/home-landing';
import { storeContact } from '@/lib/store-contact';
import { loadThemeCatalog } from '@/lib/theme-presentation';
import '../landing.css';

export default async function HomePage() {
  await connection();
  const contactUrl = storeContact();
  const catalog = await loadThemeCatalog();

  return (
    <>
      <Navigation current="home" themes={catalog} />
      <HomeLanding themes={catalog} canOrder={Boolean(contactUrl)} contactUrl={contactUrl} />
    </>
  );
}
