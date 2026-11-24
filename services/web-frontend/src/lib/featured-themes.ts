import type { ThemeListing } from '@/themes/presentation';

// Only featured IDs and layout variants are selected here; cover artwork is shared in storefront.css.
const featuredArtwork = [
  { id: 'botanical', variant: 'botanical' },
  { id: 'velvet-rose', variant: 'velvet' },
  { id: 'ivory-studio', variant: 'ivory' },
] as const;

export function selectFeaturedThemes(catalog: ThemeListing[]) {
  return featuredArtwork.flatMap(({ id, variant }) => {
    const theme = catalog.find(item => item.id === id);
    return theme ? [{ ...theme, variant }] : [];
  });
}
