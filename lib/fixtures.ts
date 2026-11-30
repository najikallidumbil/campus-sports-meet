export type DrawRole='admin'|'DRAW_ADMIN'|'ROTATE'|'RELOGIN'
export interface DrawMember {id?:string;name:string;photo:string|null}
export interface Opponent {id:string;team_id:number;team:string;logo:string|null;color:string|null;group_label?:'A'|'B'|null;members:DrawMember[]}
export interface Match {n:number;round:string;a:string;b:string|null}
export type Outcomes=Record<string,{winner:string;loser:string}>
export interface Bracket {id:string;format:'knockout'|'league';matches:Match[];roster:Opponent[];outcomes:Outcomes;published_at:string|null}
export interface PublishedFixture extends Bracket {event_id:string;name:string;category:string;kind:'team'|'individual';outdated:boolean}
export interface DrawVersion extends Bracket {state:'draft'|'preview'|'published';generation:number}
export interface DrawEvent {id:string;name:string;category:string;kind:'team'|'individual';enabled:boolean;format:Bracket['format'];third_place:boolean;closed:boolean;revision_open:boolean;generation:number;entries:Opponent[];working:DrawVersion|null;official:DrawVersion|null}
export function resolveSlot(slot:string|null,outcomes:Outcomes){
 if(!slot)return null
 if(slot.startsWith('W:'))return outcomes[slot.slice(2)]?.winner??null
 if(slot.startsWith('L:'))return outcomes[slot.slice(2)]?.loser??null
 return slot
}
