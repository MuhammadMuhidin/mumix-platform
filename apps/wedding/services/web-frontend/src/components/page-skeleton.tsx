import './page-skeleton.css';
import LandingSkeleton from './landing-skeleton';

type Layout = 'home' | 'collections' | 'cart' | 'invitation' | 'dashboard' | 'editor' | 'login';

function Card({ image = false }: { image?: boolean }) {
  return (
    <div className="loading-card">
      {image && <div className="loading-block loading-image" />}
      <div className="loading-block loading-line" />
      <div className="loading-block loading-line loading-short" />
    </div>
  );
}

export function PageSkeleton({ layout }: { layout: Layout }) {
  if (layout === 'home') return <LandingSkeleton />;
  const dashboard = layout === 'dashboard' || layout === 'editor';
  return (
    <main className={`shell page-skeleton page-skeleton--${layout}`}>
      <p role="status" className="mumix-sr-only">Memuat halaman…</p>
      <div aria-hidden="true" className="loading-layout">
        {dashboard && <aside className="loading-sidebar"><Card /><Card /></aside>}
        <div className="loading-content">
          <div className="loading-block loading-heading" />
          <div className="loading-block loading-line loading-short" />
          {layout === 'collections' && <div className="loading-block loading-control" />}
          {layout === 'login' ? (
            <div className="loading-form">
              <div className="loading-block loading-control" />
              <div className="loading-block loading-control" />
              <div className="loading-block loading-control loading-short" />
            </div>
          ) : (
            <div className="loading-grid">
              <Card image={layout === 'invitation' || layout === 'collections'} />
              <Card image={layout === 'collections'} />
              {layout === 'collections' && <><Card image /><Card image /></>}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
