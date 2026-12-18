import Link from "next/link";
import "./pagination.css";

/**
 * Pagination presentation only. The caller owns filtering and data fetching.
 * @param {{page:number, pages?:number, countText?:string, label?:string, previousHref?:string, nextHref?:string, onPrevious?:()=>void, onNext?:()=>void, disabled?:boolean}} props
 */
export default function PaginationControls({page,pages,countText,label="Halaman hasil",previousHref,nextHref,onPrevious,onNext,disabled=false}){
  return <nav className="mumix-pagination" aria-label={label}>
    <span className="mumix-pagination-info" aria-live="polite">{countText?<>{countText} · </>:null}Halaman {page}{pages!==undefined?" dari "+pages:null}</span>
    <div className="mumix-pagination-actions">
      {previousHref&&!disabled?<Link className="mumix-pagination-control" href={previousHref}>Sebelumnya</Link>:<button className="mumix-pagination-control" type="button" disabled={disabled||!onPrevious} onClick={onPrevious}>Sebelumnya</button>}
      {nextHref&&!disabled?<Link className="mumix-pagination-control" href={nextHref}>Berikutnya</Link>:<button className="mumix-pagination-control" type="button" disabled={disabled||!onNext} onClick={onNext}>Berikutnya</button>}
    </div>
  </nav>;
}
