export interface Team { logo_url?:string; color?:string; id: number; name: string }
export interface Student { id: string; name: string; team_id: number; chest_number?:string|null; photo_url?:string; profile_photo_url?:string; image_link?:string }
export interface AthleteDetailLine { event_id:string; event:string; category:Category; place:number; points:number; kind:'championship'|'tie_break' }
export interface IndividualAthlete {
  student_id: string;
  rank: number;
  name: string;
  chest_number?: string | null;
  team_id: number;
  team: string;
  logo: string | null;
  color: string | null;
  photo: string | null;
  a: number;
  b: number;
  c: number;
  tie_break: number;
  firsts: number;
  seconds: number;
  thirds: number;
  details?: AthleteDetailLine[];
}
export interface IndividualAwardsData {
  champion: IndividualAthlete | null;
  sprinter: IndividualAthlete | null;
  stamina: IndividualAthlete | null;
  rows: IndividualAthlete[];
  top_three?: IndividualAthlete[];
  candidate?: IndividualAthlete | null;
  tied?: boolean;
  cutoff_tied?: boolean;
  unfinished?: number;
  corrections?: number;
  review?: boolean;
  published?: boolean;
  draft?: IndividualAthlete | null;
  public_leaderboard?: boolean;
  leaderboard_updated_at?: string;
  published_contributing?: number;
  sources?: Record<string, { id:string; catalog_name:string; name:string; status:string|null; pending_edit:boolean; winner:IndividualAthlete|null }>;
}
export type RegistrationStatus = 'coming_soon' | 'registration_open' | 'registration_closed' | 'replacement_open' | 'replacement_closed' | 'event_completed'
export interface SportEvent { status?:ResultStatus; pending_edit?:boolean; published_at?:string|null; updated_at?:string|null; id: string; name: string; kind: 'individual' | 'team'; category:Category; registration_open:boolean; registration_status?:RegistrationStatus; team_limit:number|null; group_size:number|null; max_groups?:number|null; result_version:number }
export interface Entry { is_draft:boolean; id: string; event_id: string; student_id: string | null; team_id: number; group_label?: 'A' | 'B' | null; created_at?: string | null; updated_at?: string | null }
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
export interface PublicResult extends Award {event_id:string; team_id:number; group_label?:'A'|'B'|null; winners:{name:string;photo:string|null}[]}

export type ResultStatus='NOT_ENTERED'|'DRAFT'|'PUBLISHED'
export interface ResultAction {event_id:string; action:string; recorded_at:string}
export interface OfficialBoard {legacy?:boolean;teams:Standing[];students:Rating[];events:PublicEvent[];results:PublicResult[];totalEvents:number}

export interface RegistrationControl {scope:'global'|'category'|'event';target:string;registration_open:boolean;opens_at:string|null;closes_at:string|null;registration_status?:RegistrationStatus|null}
export interface RegistrationActivity {id:number;actor:string;scope:string;target:string;action:string;recorded_at:string;
 details:{old_start?:string|null;new_start?:string|null;old_end?:string|null;new_end?:string|null;operation?:string;team_id?:number}}
