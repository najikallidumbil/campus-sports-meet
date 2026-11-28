import {redirect} from 'next/navigation'
import {dashboard,session,SportsError} from '@/lib/sports'
import StaffWorkspace from './workspace'

export default async function StaffPage(){
  try {
    const context=await session()
    if(context.staff.role==='leader')return <StaffWorkspace data={await dashboard(context)}/>
  } catch(error) {
    if(error instanceof SportsError&&[401,403].includes(error.status))return <StaffWorkspace data={null}/>
    return <p role="alert">The staff dashboard is temporarily unavailable.</p>
  }
  redirect('/admin')
}
