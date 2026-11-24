type Chapter = 'salam' | 'mempelai' | 'acara' | 'kisah' | 'galeri' | 'hadiah' | 'ucapan' | 'penutup';

// Separate decorative row: never overlaps customer media, text or controls.
export function PostalArtwork({ chapter }: { chapter: Chapter }) {
  const envelope = chapter === 'salam' || chapter === 'ucapan' || chapter === 'penutup';
  const album = chapter === 'mempelai' || chapter === 'galeri';
  return <div className="postmark-postal-art" data-postal-chapter={chapter} aria-hidden="true">
    <svg viewBox="0 0 300 140" fill="none" focusable="false">
      <g className="postmark-trails" stroke="#a67d60" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="3 6"><path d="M8 90Q45 25 83 60T155 42T239 48T292 18M12 110Q42 92 72 106M235 105Q267 85 291 95"/></g>
      <g className="postmark-postal-float">
        {envelope ? <>
          <rect x="76" y="38" width="148" height="85" rx="3" fill="#ead3b0" stroke="#a87d56"/>
          <g className="postmark-letter-paper"><rect x="93" y="22" width="114" height="82" rx="2" fill="#fff9ef" stroke="#bfa98c"/><path d="M105 37h90M105 46h77M105 55h86M105 64h52" stroke="#b7a38a" strokeWidth="1.5"/><path d="M173 71q8-9 13 0t10-2" stroke="#7c293c" strokeWidth="1.6"/></g>
          <path d="M76 38l74 51 74-51v85H76Z" fill="#e9cda5" stroke="#a87d56"/><path d="M76 123l74-54 74 54" fill="#f3dfbf" stroke="#a87d56"/>
          <circle cx="150" cy="86" r="16" fill="#7c293c" stroke="#b77c82" strokeWidth="2"/><circle cx="150" cy="86" r="11" stroke="#e4b5ad"/><path d="M144 86l4 4 8-9" stroke="#f8e7ce" strokeWidth="1.6"/>
        </> : album ? <>
          <g transform="rotate(-10 121 66)"><rect x="70" y="18" width="105" height="98" fill="#fff9ef" stroke="#bfa98c"/><rect x="78" y="26" width="89" height="65" fill="#d7c6a7"/><path d="M78 91l24-28 21 17 17-23 27 34" fill="#879579"/><circle cx="147" cy="42" r="9" fill="#f5e3b5"/></g>
          <g transform="rotate(10 182 67)"><rect x="133" y="18" width="105" height="98" fill="#fff9ef" stroke="#bfa98c"/><rect x="141" y="26" width="89" height="65" fill="#e1c3b3"/><path d="M141 91l26-26 22 15 19-24 22 35" fill="#aa777a"/><circle cx="207" cy="42" r="8" fill="#fff0cc"/></g>
        </> : <>
          <rect x="65" y="20" width="170" height="95" rx="2" fill="#e5c8a4" stroke="#a87d56" transform="rotate(-4 150 67)"/>
          <rect x="65" y="18" width="170" height="95" rx="2" fill="#fff9ef" stroke="#bfa98c"/>
          <path d="M150 31v69M80 43h55M80 54h49M80 65h55M80 76h39M164 78h56M164 89h56M164 100h56" stroke="#b7a38a" strokeWidth="1.5"/>
          <g className="postmark-postage"><rect x="184" y="29" width="36" height="38" fill="#849179" stroke="#fff9ef" strokeWidth="4" strokeDasharray="2 2"/><path d="m190 59 8-13 6 8 10-17" stroke="#fff9ef" strokeWidth="1.7"/><circle cx="194" cy="38" r="3" fill="#fff9ef"/></g>
        </>}
      </g>
      <g className="postmark-imprint" stroke="#7c293c" strokeWidth="1.5" opacity=".65"><circle cx="246" cy="40" r="19"/><circle cx="246" cy="40" r="15"/><path d="m238 40 8-8 8 8-8 8Z M263 29q14 8 27 0M263 39q14 8 27 0M263 49q14 8 27 0"/></g>
      <g className="postmark-spark" fill="#b58659"><path d="m44 31 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/><path d="m260 96 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/></g>
    </svg>
  </div>;
}
