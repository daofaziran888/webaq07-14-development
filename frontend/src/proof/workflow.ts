import type { Errata, IssueMode } from './errata'
import { effectiveCorrections } from './errata'
import type { Proof } from './records'
import { latestApprovedByNumber } from './records'

export type DeliveryStatus = '待投递' | '待置换夹页复核' | '已撤下转新版' | '已放行'

export interface PlannedProof {
  number: string
  body: string
  errataId: string | null
  replacesErrataId: string | null
}

// 印务窗口本次更正可用的校样范围：已确认、未被同号新稿取代、且还没有作为有效件签发过。
// 未确认（待确认）或已取代的同号稿一律不会出现在可领范围里。
export function availableCorrectionsForPrint(
  errata: Errata[],
  paper: string,
  issuedErrataIds: ReadonlySet<string>,
): Errata[] {
  return effectiveCorrections(errata)
    .filter((entry) => entry.paper === paper)
    .filter((entry) => !issuedErrataIds.has(entry.id))
}

export function issuedErrataIdSet(proofs: { errataId: string | null }[]): Set<string> {
  const ids = new Set<string>()
  for (const proof of proofs) {
    if (proof.errataId) ids.add(proof.errataId)
  }
  return ids
}

// 勘误印次：只收录本次勾选且仍有效的更正，逐题一段正文。
export function planErrataProofs(
  errata: Errata[],
  selectedIds: ReadonlySet<string>,
): PlannedProof[] {
  const effective = new Map(effectiveCorrections(errata).map((entry) => [entry.id, entry]))
  const planned: PlannedProof[] = []
  for (const id of selectedIds) {
    const entry = effective.get(id)
    if (!entry) {
      throw new Error('所选更正尚未确认或已被同号新稿取代，不能作为可领件')
    }
    const previous = errata.find(
      (candidate) =>
        candidate.paper === entry.paper &&
        candidate.number === entry.number &&
        candidate.id !== entry.id &&
        candidate.status === '已取代' &&
        candidate.replacedById === entry.id,
    )
    planned.push({
      number: entry.number,
      body: entry.body,
      errataId: entry.id,
      replacesErrataId: previous ? previous.id : null,
    })
  }
  return planned
}

// 整卷印次：以最近准印的考生校样为底，逐题用有效更正替换正文；题号不重复。
export function planFullPaperProofs(proofs: Proof[], errata: Errata[], paper: string): PlannedProof[] {
  const base = latestApprovedByNumber(proofs.filter((proof) => proof.paper === paper))
  const corrections = new Map(
    effectiveCorrections(errata)
      .filter((entry) => entry.paper === paper)
      .map((entry) => [entry.number, entry]),
  )
  const numbers = new Set([...base.keys()].map((key) => key.split('::')[1]))
  for (const number of corrections.keys()) numbers.add(number)
  return [...numbers].sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true })).map((number) => {
    const correction = corrections.get(number)
    const origin = base.get(`${paper}::${number}`)
    return {
      number,
      body: correction ? correction.body : (origin?.body ?? ''),
      errataId: correction ? correction.id : null,
      replacesErrataId: null,
    }
  })
}

export function blockReasonForStatus(status: DeliveryStatus): string | null {
  switch (status) {
    case '待投递':
      return null
    case '待置换夹页复核':
      return '该投递单对应甲稿勘误，已被本次乙稿取代：暂停照甲出库，须撤掉甲夹页、换好乙夹页并复核后才可投递原卷'
    case '已撤下转新版':
      return '原投递单已撤下并转给新版整卷，不能再凭甲稿出库，请按新版领件换发'
    case '已放行':
      return '该投递单已放行'
    default:
      return '投递单状态不可办理'
  }
}

export function nextStatusForPriorOrders(mode: IssueMode): DeliveryStatus {
  return mode === '整卷' ? '已撤下转新版' : '待置换夹页复核'
}
