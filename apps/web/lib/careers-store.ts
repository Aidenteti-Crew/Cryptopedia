import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { careersSchema, type CareersData } from './careers'
import {
  emptyManualCareers,
  manualCareersSchema,
  mergeCareers,
  type ManualCareers,
} from './careers-manual'
import { careerDetailsSchema, type CareerDetail } from './careers-translate'

/* 채용 데이터 파일 읽기 · 쓰기 (서버 전용 — node:fs 를 쓰니 클라이언트 컴포넌트에서 부르지 않는다).
   요청 때마다 파일을 읽는다 — 어드민에서 고친 내용이 개발 서버를 다시 켜지 않아도 바로 보이게.
   배포 빌드에서는 빌드할 때 한 번 읽어 화면을 굳힌다. */

const DATA_DIR = join(process.cwd(), 'public', 'cryptopedia')
const read = (name: string) => JSON.parse(readFileSync(join(DATA_DIR, name), 'utf8')) as unknown

/** 어드민 파일 쓰기는 로컬 개발 서버에서만 — 배포된 사이트는 파일을 고칠 수 없고, 고쳐서도 안 된다 */
export const canEditCareers = () => process.env.NODE_ENV === 'development'

export const readCrawledCareers = (): CareersData => careersSchema.parse(read('careers.json'))

export function readManualCareers(): ManualCareers {
  try {
    return manualCareersSchema.parse(read('careers-manual.json'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyManualCareers()
    throw error
  }
}

export function writeManualCareers(doc: ManualCareers): ManualCareers {
  if (!canEditCareers()) throw new Error('careers-manual.json 은 로컬 개발 서버에서만 고칠 수 있어요')
  const saved = manualCareersSchema.parse({ ...doc, updatedAt: new Date().toISOString() })
  writeFileSync(join(DATA_DIR, 'careers-manual.json'), `${JSON.stringify(saved, null, 2)}\n`)
  return saved
}

/** 화면에 보일 공고 — 수집 + 직접 올린 공고, 숨김 제외. 고정 순서도 함께 */
export function loadCareers(): { data: CareersData; pinned: string[] } {
  const manual = readManualCareers()
  return { data: mergeCareers(readCrawledCareers(), manual), pinned: manual.pinned }
}

/** 공고 상세(한국어 정리) — 직접 올린 공고는 어드민에서 쓴 상세, 수집 공고는 번역 파일 */
export function loadCareerDetail(id: string): CareerDetail | null {
  const manual = readManualCareers().details[id]
  if (manual) return manual
  const translated = careerDetailsSchema.parse(read('careers-detail.json'))[id]
  if (!translated) return null
  const { hash: _hash, model: _model, translatedAt: _at, ...detail } = translated
  return detail
}
