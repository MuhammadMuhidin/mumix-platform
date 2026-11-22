export function ThemePreview({ id, couple }: { id: string; couple?: string }) {
  return (
    <div className={`mumix-theme-cover mumix-theme-cover--${id}`} role={couple ? 'img' : undefined} aria-label={couple} aria-hidden={!couple}>
      <span>{couple ?? 'Laras & Bima'}</span>
      <small>Undangan pernikahan</small>
    </div>
  );
}
