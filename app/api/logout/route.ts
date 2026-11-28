import type { NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { input, respond } from '@/lib/api'
export function POST(req: NextRequest) {
  return respond(async()=>{
    await input(req)
    const jar = await cookies()
    jar.delete('sports_session')
    return {}
  })
}
