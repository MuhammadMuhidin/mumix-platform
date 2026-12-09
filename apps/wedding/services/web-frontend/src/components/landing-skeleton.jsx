import './landing-skeleton.css';

export default function LandingSkeleton() {
  return (
    <div className="mumix-landing-skeleton">
      <p role="status" className="mumix-landing-skeleton-sr">Memuat halaman…</p>
      <div aria-hidden="true" className="mumix-landing-skeleton-content">
        <div className="mumix-landing-skeleton-block mumix-landing-skeleton-heading" />
        <div className="mumix-landing-skeleton-block mumix-landing-skeleton-line mumix-landing-skeleton-short" />
        <div className="mumix-landing-skeleton-grid">
          <div className="mumix-landing-skeleton-card">
            <div className="mumix-landing-skeleton-block mumix-landing-skeleton-image" />
            <div className="mumix-landing-skeleton-block mumix-landing-skeleton-line" />
            <div className="mumix-landing-skeleton-block mumix-landing-skeleton-line mumix-landing-skeleton-short" />
          </div>
          <div className="mumix-landing-skeleton-card">
            <div className="mumix-landing-skeleton-block mumix-landing-skeleton-line" />
            <div className="mumix-landing-skeleton-block mumix-landing-skeleton-line mumix-landing-skeleton-short" />
          </div>
        </div>
      </div>
    </div>
  );
}
