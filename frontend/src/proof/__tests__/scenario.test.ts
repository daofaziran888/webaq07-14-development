// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  BATCH_STORAGE_KEY,
  ERRATA_STORAGE_KEY,
  VIRTUAL_SCHOOLS,
  confirmErrata,
  createBatch,
  listErrata,
  registerErrata,
} from '@/proof/errata'
import { PROOF_STORAGE_KEY, listProofs, markProof, registerProof } from '@/proof/records'
import {
  CLAIM_KEY,
  DELIVERY_KEY,
  EDITION_KEY,
  ISSUED_KEY,
  attemptDelivery,
  claimProof,
  completeInsertSwap,
  describeProofValidity,
  issueEdition,
  listDeliveryOrders,
  listIssuedProofs,
} from '@/proof/editions'
import { availableCorrectionsForPrint, issuedErrataIdSet, planErrataProofs, planFullPaperProofs } from '@/proof/workflow'
import { resetProofStorage } from '@/proof/storage'

const KEYS = [ERRATA_STORAGE_KEY, BATCH_STORAGE_KEY, PROOF_STORAGE_KEY, EDITION_KEY, ISSUED_KEY, DELIVERY_KEY, CLAIM_KEY]

beforeEach(() => {
  resetProofStorage(KEYS)
  KEYS.forEach((key) => localStorage.removeItem(key))
})

// 完整叙事：原印次印出一摞考生卷 → 甲稿勘误放行 → 乙稿确认 → 两条交付路径。
describe('甲稿/乙稿全流程叙事', () => {
  it('路径一：同印次换夹页，暂停照甲出库，复核后续接续放行', () => {
    // 原印次考生校样已准印。
    const base = registerProof({ paper: 'P1', number: '3', body: '原卷第3题', audience: '考生', note: '内部备注' })
    markProof(base.id, '准印')

    // 校对组在两所虚拟学校批量办理，含同号两段更正。
    const batchA = createBatch('甲批', VIRTUAL_SCHOOLS[0])
    const batchB = createBatch('乙批', VIRTUAL_SCHOOLS[1])
    const jia = registerErrata({ paper: 'P1', number: '3', body: '甲稿勘误', school: batchA.school, redNote: '红笔甲' }, batchA.id)
    const yi = registerErrata({ paper: 'P1', number: '3', body: '乙稿勘误', school: batchB.school, redNote: '红笔乙' }, batchB.id)

    // 只确认甲时，乙不是可领件。
    confirmErrata(jia.id)
    expect(availableCorrectionsForPrint(listErrata(), 'P1', new Set()).map((e) => e.id)).toEqual([jia.id])

    // 甲勘误签发、领取并实际放行（夹页已配、投递单独立交出库班）。
    const first = issueEdition({ editionId: 'P1-勘误1', paper: 'P1', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([jia.id])) })
    claimProof(first.proofs[0].id)
    attemptDelivery(first.orders[0].id)
    expect(listDeliveryOrders()[0].status).toBe('已放行')

    // 乙随后确认，甲转为已取代。
    confirmErrata(yi.id)
    expect(listErrata().find((e) => e.id === jia.id)?.status).toBe('已取代')
    // 印务只能领乙，且不会把两次更正同时当有效。
    const scope = availableCorrectionsForPrint(listErrata(), 'P1', issuedErrataIdSet(listIssuedProofs()))
    expect(scope.map((e) => e.id)).toEqual([yi.id])

    // 同印次再发乙稿勘误。
    const second = issueEdition({ editionId: 'P1-勘误2', paper: 'P1', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([yi.id])) })
    expect(second.proofs[0].replacesErrataId).toBe(jia.id)

    // 出库班没看新版、凭甲稿投递单尝试：已放行的旧单保留核对，但甲稿已无效。
    expect(describeProofValidity(first.proofs[0]).usable).toBe(false)
    expect(describeProofValidity(second.proofs[0]).usable).toBe(true)

    // 再构造一张未放行的同号待投递单，验证暂停/复核链路。
    const jia2 = registerErrata({ paper: 'P2', number: '1', body: '甲2', school: batchA.school, redNote: '' }, batchA.id)
    confirmErrata(jia2.id)
    const f1 = issueEdition({ editionId: 'P2-勘误1', paper: 'P2', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([jia2.id])) })
    const yi2 = registerErrata({ paper: 'P2', number: '1', body: '乙2', school: batchB.school, redNote: '' }, batchB.id)
    confirmErrata(yi2.id)
    issueEdition({ editionId: 'P2-勘误2', paper: 'P2', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([yi2.id])) })
    const waiting = listDeliveryOrders().find((o) => o.id === f1.orders[0].id)!
    expect(waiting.status).toBe('待置换夹页复核')
    expect(() => attemptDelivery(waiting.id)).toThrow('暂停照甲出库')
    completeInsertSwap(waiting.id)
    expect(attemptDelivery(waiting.id).status).toBe('已放行')
  })

  it('路径二：完整新版整卷，撤下原待投递单并换发新版', () => {
    const base1 = registerProof({ paper: 'P3', number: '1', body: '原1', audience: '考生', note: '' })
    const base2 = registerProof({ paper: 'P3', number: '2', body: '原2', audience: '考生', note: '' })
    markProof(base1.id, '准印')
    markProof(base2.id, '准印')
    const batch = createBatch('整卷批', VIRTUAL_SCHOOLS[1])
    const jia = registerErrata({ paper: 'P3', number: '1', body: '甲稿', school: batch.school, redNote: '红笔' }, batch.id)
    confirmErrata(jia.id)
    const first = issueEdition({ editionId: 'P3-勘误1', paper: 'P3', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([jia.id])) })

    const yi = registerErrata({ paper: 'P3', number: '1', body: '乙稿', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(yi.id)

    const full = issueEdition({
      editionId: 'P3-整卷1',
      paper: 'P3',
      mode: '整卷',
      plans: planFullPaperProofs(listProofs(), listErrata(), 'P3'),
    })
    // 整卷含两题，第1题是乙稿，第2题保留原准印正文。
    expect(full.proofs.map((p) => [p.number, p.body])).toEqual([['1', '乙稿'], ['2', '原2']])
    const oldOrder = listDeliveryOrders().find((o) => o.id === first.orders[0].id)!
    expect(oldOrder.status).toBe('已撤下转新版')
    expect(oldOrder.replacedByOrderId).toBe(full.orders[0].id)
    expect(() => attemptDelivery(oldOrder.id)).toThrow('已撤下转新版')
    expect(attemptDelivery(full.orders[0].id).status).toBe('已放行')
  })
})
