import {publishedFixtures} from '@/lib/draw-server'
import FixtureGallery from './gallery'
export const dynamic='force-dynamic'
export default async function FixturePage(){
 try{return <FixtureGallery fixtures={await publishedFixtures()}/>}
 catch{return <p role="alert">Fixtures are temporarily unavailable.</p>}
}
