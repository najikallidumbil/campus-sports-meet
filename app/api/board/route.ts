import { scoreboard } from '@/lib/sports'
import { respond } from '@/lib/api'
export const dynamic = 'force-dynamic'
export function GET() { return respond(scoreboard) }
