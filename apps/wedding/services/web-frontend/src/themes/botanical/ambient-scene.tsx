import { GardenSprig } from './garden-art';

/** Rooted plants are never emitted as airborne particles. */
export function BotanicalAtmosphere({ chapter }: { chapter?: string } = {}) {
  return <div className={chapter ? 'theme-atmosphere theme-atmosphere--section' : 'theme-atmosphere'} data-chapter={chapter} aria-hidden="true">
    <div className="garden-corner garden-corner--top"><GardenSprig/></div>
    <div className="garden-corner garden-corner--bottom"><GardenSprig/></div>
    <div className="garden-air">
      {Array.from({length:4},(_, index)=><i className={'garden-petal garden-air-' + index} key={index}/>)}
      <i className="garden-light garden-air-0"/><i className="garden-light garden-air-2"/>
      {(!chapter || chapter === 'mempelai' || chapter === 'galeri' || chapter === 'penutup') && <svg className="garden-butterfly" viewBox="0 0 40 34" fill="none" focusable="false"><g className="garden-wing garden-wing--left"><path d="M20 17C13 2 1 3 3 13Q6 23 20 19Q4 23 10 30Q17 33 20 17Z" fill="#b99b62"/></g><g className="garden-wing garden-wing--right"><path d="M20 17C27 2 39 3 37 13Q34 23 20 19Q36 23 30 30Q23 33 20 17Z" fill="#b99b62"/></g><path d="M20 12v13" stroke="#46624a"/></svg>}
    </div>
  </div>;
}
