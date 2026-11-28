import {respond} from '@/lib/api'
import {publishedFixtures} from '@/lib/draw-server'
export const dynamic='force-dynamic'
export function GET(){return respond(publishedFixtures)}
