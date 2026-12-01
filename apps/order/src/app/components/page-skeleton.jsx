/** Shared non-interactive placeholder. No customer data is rendered here.
 * @param {{variant?: "landing"|"dashboard"|"list"|"form"|"detail"|"public"|"report", compact?: boolean}} props
 */
export default function PageSkeleton({variant="dashboard",compact=false}={}) {
  const list=variant==="list"||variant==="report";
  const form=variant==="form";
  const landing=variant==="landing";
  const detail=variant==="detail"||variant==="public";
  return <div className={"mumix-skeleton mumix-skeleton-"+variant+(compact?" mumix-skeleton-compact":"")} role="status" aria-label="Memuat halaman" aria-busy="true" data-mumix-skeleton={variant}>
    <span className="mumix-skeleton-sr">Memuat halaman…</span>
    <div aria-hidden="true" className="mumix-skeleton-content">
      {!compact&&<div className="mumix-skeleton-heading"><div className="mumix-skeleton-line mumix-skeleton-title"/><div className="mumix-skeleton-line mumix-skeleton-subtitle"/></div>}
      {landing&&<div className="mumix-skeleton-hero"><div><div className="mumix-skeleton-line mumix-skeleton-title"/><div className="mumix-skeleton-line"/><div className="mumix-skeleton-line mumix-skeleton-short"/></div><div className="mumix-skeleton-media"/></div>}
      {form?<div className="mumix-skeleton-panel mumix-skeleton-form">{[0,1,2].map(i=><div key={i}><div className="mumix-skeleton-line mumix-skeleton-label"/><div className="mumix-skeleton-field"/></div>)}<div className="mumix-skeleton-field mumix-skeleton-button"/></div>:<>
        {!list&&!detail&&<div className="mumix-skeleton-grid">{[0,1,2,3].map(i=><div key={i} className="mumix-skeleton-panel"><div className="mumix-skeleton-line mumix-skeleton-label"/><div className="mumix-skeleton-line mumix-skeleton-value"/><div className="mumix-skeleton-line mumix-skeleton-short"/></div>)}</div>}
        {list&&<div className="mumix-skeleton-filters">{[0,1,2].map(i=><div className="mumix-skeleton-field" key={i}/>)}</div>}
        {detail&&<div className="mumix-skeleton-panel"><div className="mumix-skeleton-media mumix-skeleton-detail-media"/><div className="mumix-skeleton-line mumix-skeleton-title"/><div className="mumix-skeleton-line"/></div>}
        <div className="mumix-skeleton-panel mumix-skeleton-rows">{[0,1,2,3].map(i=><div className="mumix-skeleton-row" key={i}><div className="mumix-skeleton-square"/><div><div className="mumix-skeleton-line"/><div className="mumix-skeleton-line mumix-skeleton-short"/></div><div className="mumix-skeleton-line mumix-skeleton-tail"/></div>)}</div>
      </>}
    </div>
  </div>;
}
