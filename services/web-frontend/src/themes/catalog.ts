export const themeCatalog = [
  { id: 'botanical', name: 'Botanical', code: 'MX-001', category: 'Floral', description: 'Hijau lembut dan tipografi klasik untuk suasana taman.', originalPrice: 149_000, price: 75_000 },
  { id: 'nocturne', name: 'Nocturne', code: 'MX-002', category: 'Klasik', description: 'Biru tengah malam dan aksen emas untuk resepsi yang intim.', originalPrice: 149_000, price: 75_000 },
  { id: 'velvet-rose', name: 'Velvet Rose', code: 'MX-003', category: 'Floral', description: 'Mawar burgundy dan aksen emas dalam bingkai romantis.', originalPrice: 149_000, price: 75_000 },
  { id: 'puspa-jawa', name: 'Puspa Jawa', code: 'MX-004', category: 'Adat Nusantara', description: 'Nuansa tanah dan emas dengan latar joglo Jawa.', originalPrice: 199_000, price: 120_000 },
  { id: 'ivory-studio', name: 'Ivory Studio', code: 'MX-005', category: 'Minimalis', description: 'Palet ivory, tipografi modern, dan ruang yang lega.', originalPrice: 149_000, price: 75_000 },
  { id: 'azura', name: 'Azura', code: 'MX-006', category: 'Pesisir', description: 'Biru laut, siluet lengkung, dan cahaya pesisir yang lembut.', originalPrice: 149_000, price: 75_000 },
] as const;

export type CatalogTheme = (typeof themeCatalog)[number];
