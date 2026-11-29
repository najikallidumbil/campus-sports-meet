export interface Team { logo_url?:string; color?:string; id: number; name: string }
export interface Student { id: string; name: string; team_id: number; photo_url?:string; profile_photo_url?:string; image_link?:string }
export interface SportEvent { status?:ResultStatus; pending_edit?:boolean; published_at?:string|null; updated_at?:string|null; id: string; name: string; kind: 'individual' | 'team'; category:Category; registration_open:boolean; team_limit:number|null; group_size:number|null; result_version:number }
export interface Entry { is_draft:boolean; id: string; event_id: string; student_id: string | null; team_id: number }
export type Staff = { role: 'admin'; team_id: null } | { role: 'leader'; team_id: number }
export interface Dashboard {participation?:import("./participation").Participation;schemaPending?:boolean; fixtures?:import('./fixtures').PublishedFixture[]; controls:RegistrationControl[]; registrationHistory?:RegistrationActivity[]; official?:OfficialBoard; history?:ResultAction[]; permissions?:string[]; registrationOpen:boolean; staff: Staff; teams: Team[]; students: Student[]; events: SportEvent[]; entries: Entry[]; members:Member[]; rules:Rule[]; drafts:Place[]; awards:Award[]; studentLimit:number|null }
export interface Standing extends Team { points: number; scored: number; a_points:number; b_points:number; c_points:number; firsts:number; seconds:number; thirds:number; overall_rank:number; logo_url?:string }
export interface Rating { id: string; name: string; team: string; points: number }

export type Category = 'A'|'B'|'C'
export interface Member { entry_id:string; event_id:string; student_id:string; team_id:number }
export interface Rule { category:Category; first_points:number; second_points:number; third_points:number }
export interface Place { event_id:string; place:number; entry_id:string }
export interface Award { entry_id:string; place:number|null; points:number }
export interface PublicEvent { published_at?:string|null; id:string; name:string; category:Category; completed:boolean }
export interface PublicResult extends Award {event_id:string; team_id:number; winners:{name:string;photo:string|null}[]}

export type ResultStatus='NOT_ENTERED'|'DRAFT'|'PUBLISHED'
export interface ResultAction {event_id:string; action:string; recorded_at:string}
export interface OfficialBoard {legacy?:boolean;teams:Standing[];students:Rating[];events:PublicEvent[];results:PublicResult[];totalEvents:number}

export interface RegistrationControl {scope:'global'|'category'|'event';target:string;registration_open:boolean;opens_at:string|null;closes_at:string|null}
export interface RegistrationActivity {id:number;actor:string;scope:string;target:string;action:string;recorded_at:string;
 details:{old_start?:string|null;new_start?:string|null;old_end?:string|null;new_end?:string|null;operation?:string;team_id?:number}}
