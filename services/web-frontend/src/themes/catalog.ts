// Daftar ID hanya untuk memuat renderer dan memvalidasi pemilihan tema.
// Nama, deskripsi, kategori, preview, dan harga dibaca dari invitation-db.
export const themeCatalog = [
  { id: 'botanical' },
  { id: 'nocturne' },
  { id: 'velvet-rose' },
  { id: 'puspa-jawa' },
  { id: 'ivory-studio' },
  { id: 'azura' },
] as const;
export type ThemeId = (typeof themeCatalog)[number]['id'];
