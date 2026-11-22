import type { ThemeListing } from '@/themes/presentation';

// Artwork paths are storefront assets, never a replacement for database theme data.
const featuredArtwork = [
  { id: 'botanical', variant: 'botanical', image: '/storefront/wedding-flowers.webp' },
  { id: 'velvet-rose', variant: 'velvet', image: '/storefront/velvet-rose.webp' },
  { id: 'ivory-studio', variant: 'ivory', image: '/storefront/ivory-studio.webp' },
] as const;

export function selectFeaturedThemes(catalog: ThemeListing[]) {
  return featuredArtwork.flatMap(({ id, variant, image }) => {
    const theme = catalog.find(item => item.id === id);
    return theme ? [{ ...theme, variant, image }] : [];
  });
}
