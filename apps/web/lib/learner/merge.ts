import { isEmptyLearnerState, type LearnerState, type ProgressEntry } from './store'

/* 처음 로그인할 때 이 브라우저의 학습 기록을 계정 기록과 합친다 (채용 별표와 같은 방식 — lib/career-account.ts).
   · 개념 진도: 같은 개념이면 나중에 기록한 쪽
   · 경로: id 기준으로 합친다 (계정 경로가 앞, 상한 MAX_PATHS)
   · 역할 · 해본 것: 계정에 있으면 계정 것 — 다른 기기에서 정해 둔 것을 덮어쓰지 않는다
   · 지금 보는 경로: 계정 것, 없으면 브라우저 것
   · 케이스 체크: 번호를 합친다
   계정에 저장해야 하면 changed = true. */

/** API(learner.dto.ts)와 같은 상한 */
export const MAX_PATHS = 50

function laterEntry(a: ProgressEntry, b: ProgressEntry): ProgressEntry {
  const ta = Date.parse(a.at)
  const tb = Date.parse(b.at)
  if (Number.isNaN(tb)) return a
  if (Number.isNaN(ta)) return b
  return tb > ta ? b : a
}

export function mergeLearner(
  account: LearnerState | null,
  local: LearnerState
): { merged: LearnerState; changed: boolean } {
  if (!account) return { merged: local, changed: !isEmptyLearnerState(local) }

  const progress = { ...account.progress }
  for (const [id, entry] of Object.entries(local.progress))
    progress[id] = progress[id] ? laterEntry(progress[id], entry) : entry

  const accountPathIds = new Set(account.paths.map((path) => path.id))
  const paths = [
    ...account.paths,
    ...local.paths.filter((path) => !accountPathIds.has(path.id)),
  ].slice(0, MAX_PATHS)
  const pathIds = new Set(paths.map((path) => path.id))
  const activePathId = [account.activePathId, local.activePathId].find(
    (id): id is string => !!id && pathIds.has(id)
  ) ?? null

  const studies = { ...account.studies }
  for (const [caseId, checks] of Object.entries(local.studies))
    studies[caseId] = [...new Set([...(studies[caseId] ?? []), ...checks])].sort((a, b) => a - b)

  const merged: LearnerState = {
    version: 1,
    profile: account.profile.role ? account.profile : local.profile,
    progress,
    paths,
    activePathId,
    ui: { onboardingDismissed: account.ui.onboardingDismissed || local.ui.onboardingDismissed },
    studies,
  }
  return { merged, changed: JSON.stringify(merged) !== JSON.stringify(account) }
}
