export function ThemePreview({ id, couple, caption }: { id: string; couple: string; caption: string }) {
  return (
    <div className={`mumix-theme-cover mumix-theme-cover--${id}`} role="img" aria-label={couple}>
      <span>{couple}</span>
      <small>{caption}</small>
    </div>
  );
}
