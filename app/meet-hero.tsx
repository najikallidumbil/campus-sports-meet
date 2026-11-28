import ManualDownload from './manual-download'
import Link from 'next/link'
import {TrackPrint} from './wafy-brand'

export default function MeetHero(){
 const edition=[process.env.MEET_INSTITUTION,process.env.MEET_EDITION,process.env.MEET_YEAR].filter(Boolean).join(' / ')
 return <section className="programme-cover">
   <div className="cover-copy"><small>Wafy Sports{edition&&' / '+edition}</small>
   <h1>Campus<br/><em>Sports Meet</em></h1>
   <div className="cover-actions"><Link href="/results">View results ↗</Link><Link href="/leaderboard">Overall standings →</Link><ManualDownload/></div></div>
   <TrackPrint/>
 </section>
}
