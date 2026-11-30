export default function TrackArt(){
 return (
  <svg className="track-art" viewBox="0 0 680 360" fill="none" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
   <defs>
    <pattern id="grain-track" width="12" height="12" patternUnits="userSpaceOnUse">
     <circle cx="2" cy="2" r="1" fill="#C9C1E8" opacity=".18"/>
    </pattern>
    <linearGradient id="art-prism" x1="0%" y1="0%" x2="100%" y2="100%">
     <stop offset="0%" stopColor="#FFB800"/>
     <stop offset="45%" stopColor="#FF7A00"/>
     <stop offset="80%" stopColor="#E60067"/>
     <stop offset="100%" stopColor="#5D1DF2"/>
    </linearGradient>
   </defs>
   <path fill="url(#grain-track)" d="M0 0h680v360H0z"/>
   <g transform="rotate(-24 340 180)">
    <rect x="18" y="100" width="850" height="346" rx="173" stroke="url(#art-prism)" strokeWidth="94" strokeOpacity="0.85"/>
    {[0,1,2,3,4,5,6].map(i=>(
     <rect key={i} x={-28+i*15} y={54+i*15} width={940-i*30} height={438-i*30} rx={219-i*15} stroke={i===4?'#FFB800':'#5D1DF2'} strokeWidth={i===4?4:1.5} strokeOpacity={i===4?0.9:0.5}/>
    ))}
   </g>
   <g fill="#150B3B" stroke="#FFB800" strokeWidth="2" strokeLinejoin="round">
    <path d="M384 75q-8-18 7-29 22-11 29 9l-3 16-12 8-2 8-18-4z"/>
    <path d="M384 78q-14-4-29 3l-46 27-49-2-16 3 9 8 60 8 54-20-26 43-17 24-49 17-49 49-16 7-3 9 24 1 64-45 56-11 34-26 37 16-25 55-1 18 10 1 15-21 38-62q7-13-6-21l-53-37 13-25 24 17q9 5 18-1l43-35 9-12-8-5-47 29-28-27q-10-12-27-12z"/>
   </g>
   <path d="m264 145 62-12m-92 23 68-12m-95 24 63-11" stroke="#00AEEF" strokeWidth="3"/>
  </svg>
 )
}
