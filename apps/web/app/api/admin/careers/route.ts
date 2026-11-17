import { NextResponse } from 'next/server'

import { manualCareersSchema } from '@/lib/careers-manual'
import { canEditCareers, readManualCareers, writeManualCareers } from '@/lib/careers-store'

/* 채용 어드민 저장 — careers-manual.json 을 통째로 받아 검사하고 쓴다.
   로컬 개발 서버에서만 열린다 (배포에서는 404). 저장한 파일은 커밋해야 배포에 반영된다. */

export const dynamic = 'force-dynamic'

const notFound = () => NextResponse.json({ message: 'Not found' }, { status: 404 })

export function GET() {
  if (!canEditCareers()) return notFound()
  return NextResponse.json(readManualCareers())
}

export async function PUT(request: Request) {
  if (!canEditCareers()) return notFound()
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ message: 'JSON 형식이 아니에요' }, { status: 400 })
  }
  const parsed = manualCareersSchema.safeParse(body)
  if (!parsed.success)
    return NextResponse.json(
      { message: '형식이 맞지 않아요', issues: parsed.error.issues.slice(0, 5) },
      { status: 400 }
    )
  return NextResponse.json(writeManualCareers(parsed.data))
}
