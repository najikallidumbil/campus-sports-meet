'use client'
import {useStaffForm} from '../staff/use-staff-form'
export default function AwardActions({internal,candidate,ready,published}:{internal:boolean;candidate?:string;ready:boolean;published:boolean}){
 const {submit,busy,notice}=useStaffForm()
 return <><form className="actions" onSubmit={e=>{
 const action=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value
 if(action!=='draft'&&!confirm(action==='publish'?'Announce the calculated Individual Champion publicly?':'Withdraw the champion announcement?')){e.preventDefault();return}
 submit(e,'champion_'+action)
 }}><input type="hidden" name="expected" value={candidate??''}/>{internal?<button value="draft" disabled={busy||!candidate}>Save announcement draft</button>:<button value="publish" disabled={busy||!candidate||!ready}>Publish Individual Champion</button>}{published&&<button value="unpublish" disabled={busy}>Unpublish champion</button>}</form><p role="status">{notice}</p></>
}
