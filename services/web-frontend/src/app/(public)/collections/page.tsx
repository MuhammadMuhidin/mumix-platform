import { connection } from 'next/server';
import { Catalog } from '@/components/catalog';
import { Navigation } from '@/components/navigation';

export default async function CollectionPage() {
  await connection();

  return (
    <>
      <Navigation current="collection" />
      <main className="mumix-page">
        <Catalog />
      </main>
    </>
  );
}
