import {jsPDF} from 'jspdf'
import type {Bracket} from '@/lib/fixtures'
import {slotText} from './bracket'

// Render with browser fonts to retain names in local scripts.
export async function exportSheet(name:string,bracket:Bracket,group:boolean){
 if(!bracket.published_at)throw Error('Unpublished sheet')
 await document.fonts.ready
 const pdf=new jsPDF({unit:'mm',format:'a4'})
 const canvas=document.createElement('canvas')
 canvas.width=1240;canvas.height=1754
 const ctx=canvas.getContext('2d')
 if(!ctx)throw Error('Canvas unavailable')
 let y=64,page=0
 function finish(){
   if(page++)pdf.addPage()
   pdf.addImage(canvas.toDataURL('image/png'),'PNG',0,0,210,297)
 }
 function start(){
   ctx!.fillStyle='#fff';ctx!.fillRect(0,0,canvas.width,canvas.height)
   ctx!.fillStyle='#150B3B';ctx!.font='bold 38px sans-serif';ctx!.fillText(name,60,70,1120)
   ctx!.font='22px sans-serif';ctx!.fillText('Campus Sports Meet · Published '+new Date(bracket.published_at!).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST',60,112)
   y=180
 }
 function line(text:string,bold=false){
   if(y>1660){finish();start()}
   ctx!.font=(bold?'bold ':'')+'26px sans-serif'
   ctx!.fillText(text,60,y,1120);y+=40
 }
 start()
 for(const m of bracket.matches){
   if(y>1480){finish();start()}
   line(m.round+' · Match '+m.n,true)
   line(slotText(m.a,bracket,group)+'  vs  '+slotText(m.b,bracket,group))
   const winner=bracket.outcomes[m.n]?.winner
   if(winner)line('Winner · '+slotText(winner,bracket,group))
   y+=20
 }
 finish();pdf.save(name.replace(/[^\p{L}\p{N} -]/gu,'')+' fixtures.pdf')
}
