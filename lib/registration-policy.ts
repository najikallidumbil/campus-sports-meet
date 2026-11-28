import type {Dashboard,SportEvent,RegistrationControl} from './types'
export function windowOpen(c:RegistrationControl,now=Date.now()) {
  return c.registration_open && (!c.opens_at || Date.parse(c.opens_at)<=now) && (!c.closes_at || now<Date.parse(c.closes_at))
}
export function registrationOpen(data:Dashboard,event:SportEvent) {
  const applicable=data.controls.filter(c=>c.scope==='global'||(c.scope==='category'&&c.target===event.category)||(c.scope==='event'&&c.target===event.id))
  return applicable.length===3 && applicable.every(c=>windowOpen(c))
}
