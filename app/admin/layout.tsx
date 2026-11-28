import {redirect} from 'next/navigation'
import {requireAdmin} from '@/lib/admin'
import {SportsError} from '@/lib/sports'
import Shell from './shell'
import './portal.css'
export const dynamic='force-dynamic'
export default async function Layout({children}:{children:React.ReactNode}){
 try{await requireAdmin()}catch(e){if(e instanceof SportsError&&[401,403].includes(e.status))redirect('/staff');throw e}
 return <Shell>{children}</Shell>
}
