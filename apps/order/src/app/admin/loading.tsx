import "./admin.css";
export default function Loading(){return <div className="order-admin stack" aria-busy="true"><p role="status">Memuat data admin…</p><div className="order-admin-stats" aria-hidden="true">{Array.from({length:6},(_,i)=><div key={i} className="order-admin-skeleton"/>)}</div></div>;}
