import { dashboard } from '@/lib/sports'
import { respond } from '@/lib/api'
export function GET() { return respond(dashboard) }
