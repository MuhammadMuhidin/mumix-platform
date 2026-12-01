"use client";
import {useParams} from "next/navigation";
import PageSkeleton from "../../components/page-skeleton";
export default function Loading(){
  const {view}=useParams<{view:string}>();
  if(view!=="invoices")return <PageSkeleton variant="list"/>;
  return <div className="mumix-skeleton cash-invoice-loading" role="status" aria-label="Memuat tagihan" aria-busy="true">
    <span className="mumix-skeleton-sr">Memuat tagihan dan tunggakan</span>
    <div className="cash-invoice-loading-tabs" aria-hidden="true">{[1,2,3].map(n=><span className="mumix-skeleton-field" key={n}/>)}</div>
    <div className="mumix-skeleton-heading" aria-hidden="true"><span className="mumix-skeleton-line mumix-skeleton-title"/><span className="mumix-skeleton-line mumix-skeleton-subtitle"/></div>
    <div className="cash-invoice-kpis" aria-hidden="true">{[1,2].map(n=><div key={n}><span className="mumix-skeleton-line mumix-skeleton-label"/><span className="mumix-skeleton-line mumix-skeleton-value"/><span className="mumix-skeleton-line mumix-skeleton-short"/></div>)}</div>
    <div className="cash-invoice-kpis" aria-hidden="true"><span className="mumix-skeleton-field"/><span className="mumix-skeleton-field"/></div>
    <span className="mumix-skeleton-field" aria-hidden="true"/>
    <div className="cash-invoice-loading-tabs" aria-hidden="true">{[1,2,3].map(n=><span className="mumix-skeleton-field" key={n}/>)}</div>
    <div className="mumix-skeleton-content" aria-hidden="true">{[1,2,3].map(n=><div className="mumix-skeleton-panel" key={n}><div className="mumix-skeleton-row"><span className="mumix-skeleton-square"/><div><span className="mumix-skeleton-line"/><span className="mumix-skeleton-line mumix-skeleton-short"/></div><span className="mumix-skeleton-line mumix-skeleton-tail"/></div><span className="mumix-skeleton-line mumix-skeleton-short"/><span className="mumix-skeleton-field"/></div>)}</div>
  </div>;
}
