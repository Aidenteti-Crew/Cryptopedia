# Chainery 교육 플랫폼 3일 기본 갖추기 — 기획서 + 검수표

> 작성 2026-12-09 · 브랜치 `feature/blockchain-ontology-skeleton` (deploy `b8b607e` 위로 rebase 완료)
> 목표 기한: 2026-12-12 · 선행 문서: `plan/blockchain-ontology-local-postgres-to-json-plan.md`
> 3일 일정이라 S1(기획)과 S2(검수표)를 한 문서에 둔다.

## 0. 목표

1. **로그인한 사용자의 학습 기록을 계정(DB)에 저장한다.** 로그인 전에는 지금처럼 브라우저에 저장한다.
2. **Avalanche만 있던 교육 데이터에 Ethereum과 Solana를 실제 데이터로 채운다.** 범위는 학습 개념과 체인별 차이, 케이스·스킬·자료, LIVE 수집 소스.

## 1. 현재 상태 (2026-12-09 코드 확인)

| 항목 | 현재 | 근거 |
|---|---|---|
| 학습 기록 | localStorage `cryptopedia-learner:v1` 한 키에 역할·해본 것·진도·경로 목록을 저장. 저장소 인터페이스 `LearnerStore`로 분리돼 있음 | `apps/web/lib/learner/store.ts`, `use-learner.ts` |
| 케이스 실습 체크 | 별도 키 `cryptopedia-study:<케이스 id>`에 체크한 번호 배열. 케이스 화면이 직접 읽고 씀 | `case-study-page.tsx:40-62`, `store.ts` `readCompletedCases` |
| 계정 저장 선례 | 채용 별표·조건: 로그인 시 `GET/PUT /api/me/career-prefs`, 첫 로그인 때 브라우저 기록을 계정에 합친 뒤 브라우저 기록 삭제 | `lib/career-account.ts`, `modules/career_pref/*`, `docs/architecture/chainery-career-prefs-2026-12-01.sql` |
| 화면 데이터 | 학습 지도·경로·개념 상세 등 화면 20여 개가 `hub.json`(Avalanche 데모, 개념 16)을 읽음 | `lib/cryptopedia-data.ts:110` |
| 새 온톨로지 | `ontology.json`(개념 63, 체인별 차이 31, 케이스 4·자료 19·스킬 6) — hub 개념 16개 전부와 화면 문구(lede·points·audience)를 포함. 화면 연결은 아직 안 됨 | `public/cryptopedia/ontology.json` |
| 체인별 차이 | solana 9 · sui 8 · avalanche 7 · evm 3 · ethereum 3 (모두 DRAFT) | 〃 |
| 체인 목록 | Ethereum은 `COMING_SOON`, **Solana는 목록에 없음** | `public/cryptopedia/chains.json` |
| 맞춤 경로 표 | 역할별 목표 개념이 Avalanche 개념 id(`concept-c-chain`, `concept-avalanche-l1` 등)로 하드코딩 | `lib/learner/tracks.ts` |
| LIVE 수집 | `sources.yaml`의 소스가 전부 avalanche 아니면 web3-kr. Ethereum·Solana 0개 | `apps/pipeline/config/sources.yaml` |

## 2. 작업 단계

### Phase A — 로그인 사용자 학습 기록 DB 저장 (1일차)

채용 별표 저장 방식(`career-account.ts`)을 그대로 따른다. 새 방식을 만들지 않는다.

**A1. DB 테이블** — `docs/architecture/chainery-learner-2026-12-09.sql` (+ rollback)

```sql
core.user_learner (
  user_id    UUID PRIMARY KEY REFERENCES core.app_user(id) ON DELETE CASCADE,
  state      JSONB NOT NULL,              -- 지금 브라우저에 저장하는 LearnerState 그대로 (케이스 체크 studies 포함)
  created_at, updated_at TIMESTAMPTZ
)
```
- **(구현 중 변경 2026-12-09)** 케이스 체크를 별도 칸 대신 `LearnerState.studies`(케이스 id → 체크한 번호)에 넣었다. 저장·합치기 흐름이 하나로 끝난다. 예전 `cryptopedia-study:<케이스>` 키는 브라우저 기록을 읽을 때 `studies`로 옮겨 온다.
- 학습 기록을 표로 쪼개지 않고 JSON 한 덩어리로 저장한다. 화면이 이미 이 모양으로 읽고 쓰기 때문이다.
- 크기 제한 CHECK(경로 수·진도 수 상한)로 비정상 요청을 막는다.
- 적용: 로컬 DB(15432)에만. 서버 DB는 팀원이 같은 SQL을 수동 적용한다.

**A2. API** — `apps/api/src/modules/learner/` (career_pref 모듈 구조 복제)
- `GET /api/me/learner` → `{ state, studies, updatedAt }` (없으면 빈 값)
- `PUT /api/me/learner` → 보낸 항목(`state` 그리고/또는 `studies`)만 저장
- JWT 가드, 사용자 id는 토큰에서만. zod로 web의 `LearnerState` 스키마와 같은 모양을 검증한다.

**A3. 웹**
- `createAccountLearnerStore()` — `LearnerStore` 인터페이스의 API 구현. `use-learner.ts`가 토큰이 있으면 이걸 쓴다.
- **첫 로그인 합치기** (`mergeLearner(account, local)` 순수 함수):
  - 진도: 같은 개념이면 `at`(기록 시각)이 늦은 쪽
  - 경로: id 기준 합집합
  - 역할·해본 것: 계정에 있으면 계정 것, 없으면 브라우저 것
  - 케이스 체크: 번호 합집합
  - 계정에 저장 성공하면 브라우저 기록을 지운다. 로그아웃 뒤 다른 계정으로 섞여 들어가지 않게 하려는 것이다.
- 케이스 화면의 localStorage 직접 읽기/쓰기를 학습 기록 저장소로 옮긴다. `readCompletedCases`도 같은 저장소를 본다.
- 저장 실패나 로그아웃 상태면 브라우저 저장으로 계속 동작한다(채용과 동일).
- ⚠️ 여러 기기에서 동시에 고치면 **나중에 저장한 쪽이 이긴다**. 3일 범위에서는 이 방식으로 두고, 기기 간 실시간 동기화는 하지 않는다.

### Phase B — 화면 데이터를 `ontology.json` 기반으로 (1~2일차)

화면 20여 개는 고치지 않는다. **`ontology.json` → 기존 `HubData` 모양으로 바꾸는 변환기** 하나를 `lib/cryptopedia-data.ts`의 hub 로더 자리에 넣는다.

- 개념: `concepts` + `learner`(lede·points·audience·body) + `relations` → hub 개념 모양
- 케이스·자료·스킬: `assets`(CASE·RESOURCE·SKILL)의 payload
- 프로젝트·업데이트·카테고리: ontology에 없으므로 당분간 `hub.json`에서 계속 읽는다
- **체인 거르기**: 지금 고른 체인(`activeChain`)에 맞는 항목만 보이게 한다.
  - 체인 무관 개념은 항상 보인다.
  - 체인 전용 개념·케이스·스킬은 그 체인에서만 보인다.
- 개념 상세: 지금 체인의 체인별 차이(variant)가 있으면 같이 보여준다.
- **초안 표시 숨기기 (2026-12-09 사용자 결정 — 베타 런칭)**: 내용은 그대로 보여주고 화면의 초안 표시만 숨긴다.
  - 숨길 것: 개념 상세의 "체이너리 초안 · 검토 중" 배지와 문구(`concept-article.tsx`)
  - `contentStatus`(DRAFT/REVIEWED)는 데이터에 그대로 둔다. 후속 작업인 **체인별 담당자 검토 → 운영 반영 페이지**가 이 값을 쓴다.
  - 확인 필요: "데모입니다" 안내 문구(`hub-shared.tsx`, `ecosystem-landscape.tsx`, `development-patch-notes.tsx`, `hub-detail-page.tsx`)는 초안 표시와 다르다. 특히 개발 업데이트의 예시 시나리오는 실제 데이터가 아니라서 문구만 숨기면 사용자를 오해시킬 수 있다 → Phase B에서 처리 방식을 묻는다.
- `tracks.ts`: 역할별 목표 개념을 **체인별 표**로 나눈다. `USED_CHAIN_KNOWN`도 체인별로 채운다.
- **동작 보존 확인(오라클)**: 바꾸기 전에 Avalanche 기준으로 역할 7개 × 경로 계산 결과를 파일로 떠 두고, 바꾼 뒤 결과와 비교한다. 개념 수가 63개로 늘어서 차이가 나면 그 차이를 하나씩 설명할 수 있어야 한다.

### Phase C — Ethereum · Solana 실제 데이터 (2~3일차)

모든 내용은 **공식 문서 출처 URL과 확인 날짜**를 붙인다. 상태는 `DRAFT`로 두고 사람이 검토한다.

**C1. 개념·체인별 차이** — 정본은 `scripts/ontology/blockchain-skeleton.json` → 로컬 시드 → `ontology.json` 추출(기존 `blockchain-local.cjs` 흐름)
- 공통 개념의 체인별 차이 채우기
  - 계정 모델, 실행 환경, 수수료 시장, 합의, 컨트랙트, 지갑, 네트워크, RPC, 토큰 표준, 확정성
  - 지금 ethereum 3개·solana 9개 → 각 10개 이상
- 체인 전용 개념 추가
  - Ethereum 예: Beacon Chain/PoS, EIP-1559, L2 롤업, ERC-20/721
  - Solana 예: Account·Program, PDA, SPL Token, Rent, Compute Unit
- 체인별 맞춤 경로 표(역할 7개)

**C2. 케이스·스킬·자료** — 체인별 최소치
- 케이스 2: 첫 컨트랙트/프로그램, 체인 데이터 읽기
- 스킬 3
- 자료 6

**C3. LIVE 수집 소스** — `sources.yaml`에 ethereum·solana 소스를 추가한다. 이미 있는 어댑터만 쓴다:
- GitHub 제안서(EIP / SIMD) — `acp-github-adapter`가 다른 저장소에도 맞는지 확인 필요
- 행사 — Luma 캘린더
- 공지·블로그 — `html-board-adapter`

로컬 DB에 1회 수집해서 화면에 나오는지 확인한다.

**C4. 체인 목록** — `chains.json`에서 Ethereum을 `AVAILABLE`로 바꾸고 Solana를 추가한다(로고 포함).

## 3. 일정과 우선순위

| 날짜 | 할 일 | 밀리면 |
|---|---|---|
| 1일차 (12/09~10) | A 전체, B 변환기 | — |
| 2일차 (12/11) | B 체인 거르기·경로 표, C1 | C1의 체인 전용 개념 수를 줄인다 |
| 3일차 (12/12) | C2, C4, C3, 전체 검증 | **C3(LIVE 수집)을 가장 먼저 뒤로 미룬다** — 학습 기능과 독립적이라서 |

## 4. 설계 3원칙 적용

1. **좁은 스코프**: 화면 20개 전환 대신 변환기 하나. 학습 기록은 표로 쪼개지 않고 JSON 통째 저장. 기기 간 실시간 동기화, 어드민 편집, GraphDB는 뺐다.
2. **단순화**: 저장은 채용 별표 방식을 복제했다. 새 패턴이 0개다. 데이터 정본은 `skeleton.json` 하나다.
3. **동작 가시성**: 각 단계마다 아래 검수표를 실행한다. 경로 계산은 전/후 결과를 파일로 비교한다. DB 저장은 브라우저 → 로그인 → 다른 브라우저로 직접 확인한다.

## 5. 위험과 가정

- ⚠️ **콘텐츠 정확도**: Ethereum·Solana 내용은 공식 문서를 근거로 쓰지만 사람 검토 전까지 `DRAFT`다. 3일 안에 검토까지 끝낼 수 있을지는 미확인.
- ⚠️ **DB 마이그레이션**: 로컬에만 적용한다. 서버 DB 적용은 팀원 몫이다(서버 env 템플릿과 같이 전달).
- ⚠️ **`acp-github-adapter`가 EIP·SIMD 저장소 구조에도 맞는지 미확인** → C3 시작 전에 관측(S0.5)한다.
- 가정: Avalanche 경로는 개념이 늘어도 **기존 목표 개념과 순서가 유지**돼야 한다(오라클 비교로 확인).

## 6. 검수표

범례: `-` 미착수 · `W` 진행 중 · `T` 테스트 통과 · `✅` 검수 완료

| # | 항목 | 확인 방법 | 상태 |
|---|---|---|---|
| A-1 | 마이그레이션 적용·되돌리기 | 로컬 DB에 적용 → rollback → 재적용, `\d core.user_learner` | T (12/09 로컬) |
| A-2 | API 본인 것만 읽고 씀 | api 테스트: 토큰 없음 401, 다른 사용자 데이터 안 보임, 잘못된 모양 400 | T (`learner.http.spec.ts` 5개) |
| A-3 | 합치기 규칙 | web 단위 테스트: 진도 시각 비교, 경로 합집합, 역할 우선순위, 케이스 번호 합집합 | T (`merge.test.ts` 9개) |
| A-4 | 로그인 전 동작 그대로 | 기존 `learner.test.ts` 통과 + 로그아웃 상태 수동 확인 | T (web 테스트 376/0, 기준선 367/0 · 비로그인 기록 유지, 로그아웃 뒤 브라우저 기록 없음) |
| A-5 | 실제 흐름 | 브라우저 A에서 비로그인 진도 → 로그인(합쳐짐, 브라우저 기록 삭제) → 브라우저 B 로그인 시 같은 진도 | T (12/09 Playwright·시스템 Chrome, 브라우저 컨텍스트 2개 = 기기 2대, 14/14) |
| A-6 | 케이스 체크 계정 저장 | 케이스 체크 → 다른 브라우저에서 같은 체크, 경로에 '완료' 표시 | T (기기 B 화면에서 해제·재체크 → 기기 A 에서 같은 체크) |

A-5·A-6 확인 환경: 로컬 DB에 deploy 마이그레이션 3개(events · password-login · career-prefs) 적용, 테스트 계정 `learner-test@example.test`(로컬 DB 전용, 비밀번호는 저장소 밖)를 직접 만들어 비밀번호 로그인.
| B-1 | 변환기 출력 형식 | `hubSchema`로 검증 통과, 개념 63 | T (`ontology-hub.test.ts` 9개 · 기존 16개 개념의 학습자 문구·출처·관계 설명 그대로, 선행 순환 0) |
| B-2 | Avalanche 경로 보존 | 역할 7개 × 전/후 경로 비교 — 차이는 모두 설명됨 | T (아래 B-2 기록) |
| B-3 | 체인 거르기 | 체인 바꾸면 체인 전용 항목만 바뀌고 공통 개념은 유지 | T (Avalanche 63 · Ethereum 56 · Solana 55 개념, C-Chain 은 Avalanche 만) |
| B-4 | 기존 화면 회귀 | web 테스트 전체 + `tsc --noEmit`(기존 무관 에러 제외) + 학습 지도·개념 상세·내 경로 화면 직접 확인 | T (web 386/0, 새 tsc 에러 0, Playwright 화면 8/8·콘솔 에러 0) |

**B-2 기록 (2026-12-09)** — 오라클: 바꾸기 전 Avalanche 경로 13개(역할 7 + 목표 6)를 파일로 떠서 비교.
- 기존 단계는 하나도 빠지지 않는다. 예외 하나: **EVM** — 새 골격에서 "네트워크의 선행 = EVM" 관계가 없어져 EVM 이 목표가 아닌 경로(middle · bd · 생태계 조사 · 에이전트 스킬)에서 빠진다.
- 경로가 길어진다 (입문자 10 → 17). 새 골격의 실제 기초 개념(키와 서명 · 주소 · 계정 모델 · 트랜잭션 · 실행 환경 · 네이티브 토큰)이 선행으로 들어오기 때문.
- **결정(기본값)**: 골격 규약은 "상위 → 하위도 학습 순서"지만 **최상위 장 8개**(네트워크와 합의 · 계정과 상태 …)는 목차의 장 제목이라 선행 단계로 넣지 않는다. 넣으면 입문자 21단계. `hubFromOntology(..., { rootsAsSteps: true })` 로 바꿀 수 있다.
- 관계 방향: ontology "from 이 to 의 <type>" → hub 는 to 개념에 from 을 단다. 상위(SUBTOPIC) · 기반(EXTENDS) 개념은 hub 에서 PREREQUISITE.

**Phase B 에서 함께 한 것**: 개념 화면 초안 표시 숨김(`SHOW_CONTENT_STATUS = false`), 체인별 차이 상자("<체인>에서는"), Ethereum 을 EVM 계열에 추가, 새 개념 탭 제목, 학습 지도의 관련 개념 점선은 고른 개념에 닿을 때만.
**미룬 것**: 경로에 체인별 차이 단계(`개념@네트워크`) 끼우기 — 체인 데이터가 채워지는 Phase C 에서. 역할별 목표 개념 표(`tracks.ts`)의 체인별 분리도 Phase C.
| C-1 | 온톨로지 검증 | `blockchain-local.cjs check` 통과, 재추출 결과 일치(`verify`) | T (66 개념 · 112 관계 · 56 체인별 차이 · 50 자료, dry-run → reset → seed → export → verify) |
| C-2 | 출처 | Ethereum·Solana 항목 모두 출처 URL·확인 날짜 있음 | T (출처 28개 추가, checkedAt 2026-12-09) |
| C-3 | 체인별 경로 | Ethereum·Solana × 역할 7개 경로가 비지 않고, 다른 체인 전용 개념이 섞이지 않음 | T (`learner.test.ts` 체인별 테스트) |
| C-4 | 체인 목록 | 체인 선택 화면에 Ethereum·Solana가 열리고 로고가 나옴 | T (Playwright 9/9 · 콘솔 에러 0) |
| C-5 | LIVE 수집 | 소스별 1회 수집 성공 건수 기록, 화면 노출 확인 | T (Geth 10 · Lighthouse 10 · Agave 10 · Firedancer 10 · Anchor 10 수집, 50건 모두 TECH_UPDATE. 체인별 스냅샷 `live/<체인>/`, 개발 업데이트 화면 Playwright 3/3) |

**C 기록 (2026-12-09)**
- 근거 확인: ethereum.org · eips.ethereum.org 는 직접 응답(200) 확인. solana.com 은 자동 요청을 막아(429) 같은 문서의 공식 원본 저장소 `solana-foundation/solana-com`(apps/docs/content/docs/en)에서 내용 확인 — 출처 `reviewNote`에 남김. Solana 문서는 Alpenglow 이후 기준(finalized 1초 미만, 지분 80%/60% 인증)이라 그대로 반영.
- 정본 위치: 개념 · 관계 · 체인별 차이 = `scripts/ontology/blockchain-skeleton.json`, 출처 · 자료 · 스킬 · 케이스 · 새 개념 학습자 문구 = `hub.json`.
- 추가: 체인 전용 개념 3(PDA · 컴퓨트 유닛 · Blob), 체인별 차이 25(Ethereum 11 · Solana 11 · EVM 3), 자료 12 · 스킬 5 · 케이스 4 · 프로젝트 2, 역할별 경로 표 `CHAIN_TRACKS`(Ethereum · Solana).
- 별칭 이동: `compute unit`·`CU`(solana) 가스 → 컴퓨트 유닛, `blob`·`EIP-4844`·`proto-danksharding`(ethereum) 데이터 가용성 → Blob.
- 함께 고친 것: ontology.json 이 자료를 id 순으로 내보내 **화면 목록 순서가 바뀌던 문제** → 변환기가 hub.json 순서를 지킨다. Anchor 자료 분류(TOOL → CODE). **Solana · Ethereum 홈에 Avalanche 부제 · 소개 · 공식 링크가 나오던 문제** → 체인 이름 중립 문구, 링크 없음. 범위 배지 체인 이름.
- hub.json 은 이제 단독으로 완결되지 않는다(온톨로지 개념 참조) → 모양만 `hubFileSchema`로 읽고, 참조 검사는 합친 결과에서. 테스트도 화면이 받는 데이터(`lib/hub-test-data.ts`)로 검사.
- 남은 것: 공통 개념 47개의 출처 · 학습자 문구(지금은 온톨로지 설명문 "~다"체), Ethereum · Solana 홈 전용 문구, 체인 포인트 색(공식 브랜드 색 미확인이라 등록 안 함).

### C3 기록 (12/09) — LIVE 분류

- **NOISE 원인**: 분류 프롬프트가 "공식 Avalanche 소스"로 고정돼 있어, 모델이 "아발란체가 아니라 이더리움 릴리스라 가치 없음"으로 판정했다. 프롬프트를 체인 중립으로 바꾸고 메시지에 `Chain:` 줄을 넣었다. 중요도 기준도 "그 체인 생태계"로 바꿨다.
- **실패 원인**: glm(z-ai/glm-5.3-flash)이 4000 토큰을 생각에만 쓰고 답을 비웠다(`finish_reason=length`). 클라이언트가 생각 문장을 답으로 읽어 JSON 오류가 났다. → 토큰이 끝나 답이 없으면 오류로 처리하고, `LLM_REASONING_EFFORT`(선택, 예: `low`)를 보낼 수 있게 했다. low 로 건당 약 5초.
- **Agave**: 릴리스 피드의 엔티티 확장이 23,113개라 파서 상한(20,000)에 걸렸다. 상한을 100,000 으로 올렸다(엔티티 하나당 크기 제한은 그대로).
- **스냅샷**: `public/cryptopedia/live/<체인>/` 로 나눴다. Avalanche 파일은 내용 그대로 옮겼다. `node apps/web/scripts/snapshot-live-feed.mjs <API> ethereum,solana`.
- **화면 문구**: 개발 업데이트·체인/프로젝트 화면의 "Avalanche" 고정 문구를 지금 체인 이름으로 바꿨다.

