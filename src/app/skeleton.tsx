export default function Loading() {
  return (
    <div className="loading" role="status" aria-label="Memuat halaman">
      <div className="skeleton skeleton-title" aria-hidden="true" />
      <div className="skeleton skeleton-card" aria-hidden="true" />
      <div className="skeleton skeleton-card" aria-hidden="true" />
    </div>
  );
}
