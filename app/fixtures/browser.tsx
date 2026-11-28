import {fixturePage} from '@/lib/draw-server'
import Gallery from './gallery'
export default async function FixtureBrowser({selected,managerTeam}:{selected?:string;managerTeam?:number}){
 try{const data=await fixturePage(selected&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(selected)?selected:null)
 return <Gallery {...data} managerTeam={managerTeam}/>}
 catch{return <p role="alert">Fixtures are temporarily unavailable.</p>}
}
