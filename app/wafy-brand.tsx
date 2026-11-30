export const markPath = 'M5 7h13l7 39 13-23h12l4 23L77 7h15L54 72H42l-4-24-14 24H16z'

export function BrandMark(){
 return (
  <svg className="wafy-mark" viewBox="0 0 97 80" aria-hidden="true">
   <defs>
    <linearGradient id="wafy-prism" x1="0%" y1="0%" x2="100%" y2="100%">
     <stop offset="0%" stopColor="#FFB800"/>
     <stop offset="38%" stopColor="#FF7A00"/>
     <stop offset="72%" stopColor="#E60067"/>
     <stop offset="100%" stopColor="#5D1DF2"/>
    </linearGradient>
   </defs>
   <path d={markPath} fill="url(#wafy-prism)"/>
  </svg>
 )
}

// Colour-graded, 3D-layered W letter banner with kinetic track lines.
export function TrackPrint(){
 return (
  <svg className="track-print w-banner-svg" viewBox="0 0 540 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
   <defs>
    <linearGradient id="w-stage-bg" x1="0%" y1="0%" x2="100%" y2="100%">
     <stop offset="0%" stopColor="#150B3B"/>
     <stop offset="50%" stopColor="#21115C"/>
     <stop offset="100%" stopColor="#10072E"/>
    </linearGradient>
    <radialGradient id="w-glow-warm" cx="28%" cy="28%" r="58%">
     <stop offset="0%" stopColor="#FF7A00" stopOpacity="0.48"/>
     <stop offset="48%" stopColor="#E60067" stopOpacity="0.22"/>
     <stop offset="100%" stopColor="#150B3B" stopOpacity="0"/>
    </radialGradient>
    <radialGradient id="w-glow-cool" cx="78%" cy="76%" r="55%">
     <stop offset="0%" stopColor="#00AEEF" stopOpacity="0.4"/>
     <stop offset="45%" stopColor="#5D1DF2" stopOpacity="0.28"/>
     <stop offset="100%" stopColor="#150B3B" stopOpacity="0"/>
    </radialGradient>
    <linearGradient id="w-letter-grad" x1="0%" y1="0%" x2="100%" y2="100%">
     <stop offset="0%" stopColor="#FFD000"/>
     <stop offset="28%" stopColor="#FF7A00"/>
     <stop offset="60%" stopColor="#E60067"/>
     <stop offset="85%" stopColor="#6C2BF5"/>
     <stop offset="100%" stopColor="#00AEEF"/>
    </linearGradient>
    <linearGradient id="w-letter-rim" x1="0%" y1="0%" x2="100%" y2="0%">
     <stop offset="0%" stopColor="#FFF2B2" stopOpacity="0.9"/>
     <stop offset="50%" stopColor="#FF9AD5" stopOpacity="0.6"/>
     <stop offset="100%" stopColor="#8CE4FF" stopOpacity="0.85"/>
    </linearGradient>
    <filter id="w-soft-glow" x="-25%" y="-25%" width="150%" height="150%">
     <feGaussianBlur stdDeviation="14" result="blur"/>
     <feMerge>
      <feMergeNode in="blur"/>
      <feMergeNode in="SourceGraphic"/>
     </feMerge>
    </filter>
   </defs>

   {/* Colour-graded ambient stage */}
   <rect width="540" height="420" fill="url(#w-stage-bg)"/>
   <rect width="540" height="420" fill="url(#w-glow-warm)"/>
   <rect width="540" height="420" fill="url(#w-glow-cool)"/>

   {/* Kinetic diagonal track lanes */}
   <g transform="translate(-40 -20) skewX(-14)" fill="none">
    {Array.from({length:14},(_,i)=>(
     <path
      key={i}
      transform={`translate(${i*16} 0)`}
      d="M-60 -40 120 460"
      stroke={i%4===0?'#FF7A00':i%2===0?'#5D1DF2':'#00AEEF'}
      strokeOpacity={i%4===0?0.38:0.18}
      strokeWidth={i%4===0?2.5:1}
     />
    ))}
   </g>

   {/* 3D Layered Colour-Graded W Centerpiece */}
   <g className="w-banner-float" transform="translate(88 64) scale(3.75)">
    {/* Ambient prism aura */}
    <path d={markPath} fill="url(#w-letter-grad)" opacity="0.45" filter="url(#w-soft-glow)" transform="translate(0 3)"/>
    {/* 3D extruded depth shadow */}
    <path d={markPath} fill="#0B0424" opacity="0.85" transform="translate(3.5 5)"/>
    <path d={markPath} fill="#3E109C" opacity="0.7" transform="translate(1.8 2.6)"/>
    {/* Main colour-graded W */}
    <path d={markPath} fill="url(#w-letter-grad)" stroke="url(#w-letter-rim)" strokeWidth="0.9" strokeLinejoin="round"/>
   </g>
  </svg>
 )
}
