export function ThemePreview({ id }: { id: string }) {
  return (
    <div className={`mumix-theme-cover mumix-theme-cover--${id}`} aria-hidden="true">
      <span>Laras &amp; Bima</span>
      <small>Undangan pernikahan</small>
    </div>
  );
}
