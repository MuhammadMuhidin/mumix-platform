/** Decorative red velvet cake illustration. No text, image downloads or runtime timers. */
export function VelvetCakeArt() {
  return (
    <div className="velvet-cake-art" aria-hidden="true">
      <svg viewBox="0 0 300 250" fill="none" focusable="false">
        <ellipse className="velvet-cake-art__shadow" cx="150" cy="217" rx="110" ry="18" fill="#3f132b" fillOpacity=".18" />
        <ellipse cx="150" cy="211" rx="111" ry="25" fill="#f9e9d9" stroke="#cba58c" strokeWidth="3" />
        <ellipse cx="150" cy="208" rx="99" ry="17" fill="#fff9ed" stroke="#e9cbb3" strokeWidth="2" />
        <g className="velvet-cake-art__slice">
          {/* Three visible crimson sponge layers with vanilla cream in between. */}
          <path d="M66 97 195 113 193 197 70 179Z" fill="#932c42" />
          <path d="M195 113 243 96 232 174 193 197Z" fill="#59172d" />
          <path d="m67 122 127 17-.2 13L68 135Z" fill="#fff1d9" />
          <path d="m68 156 125 17-.2 12L69 169Z" fill="#fff1d9" />
          <path d="m194 139 45-16-2 12-43 17Z" fill="#e6b7a8" />
          <path d="m194 173 40-15-2 12-39 15Z" fill="#e6b7a8" />
          <path d="M76 105 194 120 192 129 76 114Z" fill="#be5364" fillOpacity=".75" />
          <path d="M78 144 193 160" stroke="#ce6c75" strokeWidth="3" strokeLinecap="round" opacity=".5" />
          <path d="M79 176 186 191" stroke="#e08989" strokeWidth="2" strokeLinecap="round" opacity=".6" />
          {/* Iced triangular top and a soft dripping edge. */}
          <path d="M59 98 139 37 247 96 195 120Z" fill="#f7e6d7" stroke="#e6c4ad" strokeWidth="3" strokeLinejoin="round" />
          <path d="M59 98c8 5 10 12 15 11 5-1 2-10 9-10 7 1 4 16 12 17 7 0 7-9 13-8 6 0 5 16 13 16 7 0 7-10 13-8 6 1 6 18 14 18s6-10 14-9c7 2 5 15 13 15 8 0 6-10 12-9l8-11-136-21Z" fill="#fff6e9" />
          <path d="m84 88 56-40 69 38" stroke="#fffdf4" strokeWidth="6" strokeLinecap="round" opacity=".75" />
          <path d="M198 118 246 95 243 107 198 130Z" fill="#e3b6a2" />
          <path d="M87 92c22-7 51-6 76-5" stroke="#d9b39e" strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
          <g className="velvet-cake-art__berry">
            <path d="M133 46c-9-18-2-24 6-25 8 1 13 10 7 25" fill="#7a1e34" />
            <path d="M135 26c-16 1-19-7-21-13 14 0 20 4 23 12Zm8 0c4-16 12-20 20-18-2 12-9 17-19 19Z" fill="#6c7950" />
            <path d="M138 18c0 6 0 12 1 19" stroke="#4c613d" strokeWidth="3" strokeLinecap="round" />
            <path d="M126 40c7-5 17-5 23 1" stroke="#f1a1a2" strokeWidth="3" strokeLinecap="round" opacity=".75" />
          </g>
          <g fill="#f4c1a5" opacity=".8">
            <circle cx="97" cy="119" r="2.3" /><circle cx="160" cy="158" r="2" />
            <circle cx="115" cy="182" r="1.5" /><circle cx="218" cy="150" r="1.7" />
          </g>
        </g>
        {/* Crumbs and gold dust breathe independently around the cake. */}
        <g className="velvet-cake-art__crumb velvet-cake-art__crumb--one" fill="#bb5b62">
          <circle cx="45" cy="154" r="4" /><circle cx="37" cy="166" r="2" />
        </g>
        <g className="velvet-cake-art__crumb velvet-cake-art__crumb--two" fill="#b76a69">
          <circle cx="252" cy="139" r="4" /><circle cx="262" cy="151" r="2" />
        </g>
        <g className="velvet-cake-art__crumb velvet-cake-art__crumb--three" fill="#d9a36c">
          <circle cx="83" cy="40" r="3" /><circle cx="91" cy="28" r="2" />
        </g>
        <g className="velvet-cake-art__sparkle" fill="#e4b579">
          <path d="m49 64 4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" />
          <path d="m259 56 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" />
          <circle cx="230" cy="28" r="2.8" />
        </g>
      </svg>
    </div>
  );
}
