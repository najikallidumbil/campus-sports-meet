import { NextRequest, NextResponse } from 'next/server'
import { SportsError } from './sports'
export async function respond(fn: () => Promise<unknown>) {
  const headers = {'Cache-Control':'private, no-store'}
  try { return NextResponse.json(await fn(),{headers}) }
  catch(e) {
    const known = e instanceof SportsError
    return NextResponse.json({error:known ? e.message : 'Sports service unavailable.'},{status:known ? e.status : 500,headers})
  }
}
export async function input(req: NextRequest): Promise<Record<string,string>> {
  const origin = req.headers.get('origin')
  if (!origin || new URL(origin).host !== req.headers.get('host') || !req.headers.get('content-type')?.startsWith('application/json'))
    throw new SportsError(403,'Invalid form origin.')
  const reader = req.body?.getReader()
  if (!reader) throw new SportsError(400,'Missing form.')
  const decoder = new TextDecoder()
  let raw = '', size = 0
  while (true) {
    const {done,value} = await reader.read()
    if (done) break
    size += value.length
    if (size > 8192) { await reader.cancel(); throw new SportsError(413,'Form too large.') }
    raw += decoder.decode(value,{stream:true})
  }
  try {
    const result = JSON.parse(raw+decoder.decode())
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error()
    return Object.fromEntries(Object.entries(result).map(([k,v])=>[k,typeof v==='string' || typeof v==='number' || typeof v==='boolean' ? String(v) : Array.isArray(v) ? JSON.stringify(v) : '']))
  } catch { throw new SportsError(400,'Invalid form.') }
}

