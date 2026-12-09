import { readFileSync } from 'node:fs'

import { hubFileSchema, type HubData } from './cryptopedia-hub'
import { hubFromOntology } from './ontology-hub'

/* 테스트 전용 — 화면이 실제로 받는 학습 데이터(hub.json + ontology.json, 체인 거르기 전)를 public 파일에서 만든다.
   hub.json 만으로는 온톨로지 개념을 가리키는 참조가 풀리지 않으므로 단독으로 hubSchema 검사를 하지 않는다. */

export function readPublicJson(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../public/cryptopedia/${name}`, import.meta.url), 'utf8'))
}

export function readHubFile() {
  return hubFileSchema.parse(readPublicJson('hub.json'))
}

export function fullHub(): HubData {
  return hubFromOntology(readPublicJson('ontology.json'), readHubFile())
}

/* 케이스 · 스킬을 모두 공개한 것으로 친 데이터 — 화면 컴포넌트의 동작(케이스 학습 · 스킬 다운로드 · 경로)을 검사할 때.
   베타 데이터는 대부분 준비 중이라, 실제 공개 여부는 따로 검사한다 (hub-pages.test 의 준비 중 테스트) */
export function publishedHub(): HubData {
  const hub = fullHub()
  return {
    ...hub,
    cases: hub.cases.map((item) => ({ ...item, status: 'PUBLISHED' as const })),
    skills: hub.skills.map((item) => ({ ...item, status: 'PUBLISHED' as const })),
  }
}
