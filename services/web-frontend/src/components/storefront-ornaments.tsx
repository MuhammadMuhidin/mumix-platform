/** Ilustrasi dekoratif storefront saja; tidak menjadi bagian dari konten undangan. */
type Scene = 'hero' | 'featured' | 'proof' | 'steps' | 'faq' | 'final' | 'collections' | 'customer' | 'admin';

const decorationCount: Record<Scene, number> = {
  hero: 8,
  featured: 6,
  proof: 5,
  steps: 6,
  faq: 6,
  final: 7,
  collections: 10,
  customer: 9,
  admin: 9,
};

export function StorefrontOrnaments({ scene }: { scene: Scene }) {
  return (
    <span className={`mumix-floral-scene mumix-floral-scene--${scene}`} aria-hidden="true">
      {Array.from({ length: decorationCount[scene] }, (_, index) => (
        <span className="mumix-floral-motif" key={index} />
      ))}
    </span>
  );
}
