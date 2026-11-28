export const markPath = 'M5 7h13l7 39 13-23h12l4 23L77 7h15L54 72H42l-4-24-14 24H16z'

export function BrandMark(){
 return <svg className="wafy-mark" viewBox="0 0 97 80" aria-hidden="true"><path d={markPath} fill="currentColor"/></svg>
}

// Parallel strokes extend the arm of the W into track lanes.
export function TrackPrint(){
 return <svg className="track-print" viewBox="0 0 540 370" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <rect width="540" height="370" fill="#00B884"/>
 <g transform="translate(-45 -25) skewX(-9)" fill="none" stroke="#0B3B2E">
 {Array.from({length:13},(_,i)=><path key={i} transform={'translate('+i*8+' 0)'} d="M-95 -42 52 426 197 175 244 364 526 -124" strokeWidth={i%4===0?3:1}/>)}
 </g><g transform="translate(68 21) scale(4.9)" fill="#0B3B2E"><path d={markPath}/></g>
 </svg>
}
