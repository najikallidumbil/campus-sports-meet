import Results from './results'
import {scoreboard} from '@/lib/sports'
export const dynamic='force-dynamic'
export default async function Scoreboard(){
  try {return <Results board={await scoreboard()}/>}
  catch {return <p role="alert">Standings are temporarily unavailable.</p>}
}
