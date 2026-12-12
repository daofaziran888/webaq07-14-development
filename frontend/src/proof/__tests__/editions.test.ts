// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  ERRATA_STORAGE_KEY,
  BATCH_STORAGE_KEY,
  confirmErrata,
  createBatch,
  listErrata,
  registerErrata,
  rejectErrata,
  VIRTUAL_SCHOOLS,
} from '@/proof/errata'
import { PROOF_STORAGE_KEY, registerProof, markProof, listProofs } from '@/proof/records'
import {
  CLAIM_KEY,
  DELIVERY_KEY,
  EDITION_KEY,
  ISSUED_KEY,
  attemptDelivery,
  claimProof,
  claimsOfProof,
  completeInsertSwap,
  describeProofValidity,
  issueEdition,
  listDeliveryOrders,
  listIssuedProofs,
  proofsOfEdition,
  suggestEditionId,
} from '@/proof/editions'
import { availableCorrectionsForPrint, issuedErrataIdSet, planErrataProofs, planFullPaperProofs } from '@/proof/workflow'
import { resetProofStorage } from '@/proof/storage'

const ALL_KEYS = [ERRATA_STORAGE_KEY, BATCH_STORAGE_KEY, PROOF_STORAGE_KEY, EDITION_KEY, ISSUED_KEY, DELIVERY_KEY, CLAIM_KEY]

beforeEach(() => {
  resetProofStorage(ALL_KEYS)
  for (const key of ALL_KEYS) localStorage.removeItem(key)
})

describe('两所虚拟学校批量办理错字更正', () => {
  it('批量登记多条更正并含两段同号更正，校对组逐条确认', () => {
    expect([...VIRTUAL_SCHOOLS]).toEqual(['南岭实验学校', '云汀外国语学校'])
    const batchA = createBatch('第一批错字', VIRTUAL_SCHOOLS[0])
    const batchB = createBatch('第二批错字', VIRTUAL_SCHOOLS[1])
    const c1 = registerErrata({ paper: 'P1', number: '1', body: '更正1', school: batchA.school, redNote: '红笔：第1题错字' }, batchA.id)
    const c2 = registerErrata({ paper: 'P1', number: '2', body: '更正2', school: batchA.school, redNote: '' }, batchA.id)
    const jia = registerErrata({ paper: 'P1', number: '3', body: '甲稿', school: batchB.school, redNote: '红笔：甲' }, batchB.id)
    const yi = registerErrata({ paper: 'P1', number: '3', body: '乙稿', school: batchB.school, redNote: '红笔：乙' }, batchB.id)
    confirmErrata(c1.id)
    confirmErrata(c2.id)
    confirmErrata(jia.id)
    // 确认乙稿前，印务窗口只能看到已确认稿，乙稿未确认不可领。
    let available = availableCorrectionsForPrint(listErrata(), 'P1', new Set())
    expect(available.map((entry) => entry.body).sort()).toEqual(['更正1', '更正2', '甲稿'])
    expect(available.some((entry) => entry.id === yi.id)).toBe(false)

    confirmErrata(yi.id)
    const after = listErrata()
    const jiaRow = after.find((entry) => entry.id === jia.id)!
    const yiRow = after.find((entry) => entry.id === yi.id)!
    expect(jiaRow.status).toBe('已取代')
    expect(jiaRow.replacedById).toBe(yi.id)
    expect(yiRow.status).toBe('已确认')

    // 乙确认后同号只剩乙稿有效。
    available = availableCorrectionsForPrint(listErrata(), 'P1', new Set())
    const numbers = available.map((entry) => entry.number)
    expect(numbers.filter((number) => number === '3')).toHaveLength(1)
    expect(available.find((entry) => entry.number === '3')?.body).toBe('乙稿')
  })

  it('未确认更正不能进入签发，已确认后才能办理', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const pending = registerErrata({ paper: 'P9', number: '1', body: '待定', school: batch.school, redNote: '' }, batch.id)
    expect(() => planErrataProofs(listErrata(), new Set([pending.id]))).toThrow()
    confirmErrata(pending.id)
    const plans = planErrataProofs(listErrata(), new Set([pending.id]))
    expect(plans[0].body).toBe('待定')
  })

  it('待确认稿可退回，已确认稿不能直接退回', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const entry = registerErrata({ paper: 'P8', number: '1', body: 'x', school: batch.school, redNote: '' }, batch.id)
    rejectErrata(entry.id)
    expect(listErrata()).toHaveLength(0)
    const again = registerErrata({ paper: 'P8', number: '1', body: 'x', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(again.id)
    expect(() => rejectErrata(again.id)).toThrow()
  })
})

describe('勘误印次与投递拦截（同印次换夹页）', () => {
  it('甲稿勘误签发后乙稿确认：出库班凭旧投递单被拦截，换夹页复核后接续放行', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const jia = registerErrata({ paper: 'P1', number: '3', body: '甲稿勘误', school: batch.school, redNote: '红笔甲' }, batch.id)
    confirmErrata(jia.id)

    const edition1 = issueEdition({
      editionId: suggestEditionId('P1', '勘误'),
      paper: 'P1',
      mode: '勘误',
      plans: planErrataProofs(listErrata(), new Set([jia.id])),
    })
    expect(edition1.edition.id).toBe('P1-勘误1')
    const jiaProof = edition1.proofs[0]
    const jiaOrder = edition1.orders[0]
    expect(jiaOrder.status).toBe('待投递')

    // 领走甲稿勘误，旧印次可打开，重领题号正文不变。
    claimProof(jiaProof.id)
    claimProof(jiaProof.id)
    expect(claimsOfProof(jiaProof.id)).toHaveLength(2)
    expect(proofsOfEdition(edition1.edition.id)[0].body).toBe('甲稿勘误')

    // 出库班凭原待投递记录放行甲稿（甲获准阶段）。
    expect(attemptDelivery(jiaOrder.id).status).toBe('已放行')

    // 乙稿确认并同印次再发勘误。
    const yi = registerErrata({ paper: 'P1', number: '3', body: '乙稿勘误', school: batch.school, redNote: '红笔乙' }, batch.id)
    confirmErrata(yi.id)
    expect(availableCorrectionsForPrint(listErrata(), 'P1', issuedErrataIdSet(listIssuedProofs())).map((entry) => entry.id)).toEqual([yi.id])

    const edition2 = issueEdition({
      editionId: suggestEditionId('P1', '勘误'),
      paper: 'P1',
      mode: '勘误',
      plans: planErrataProofs(listErrata(), new Set([yi.id])),
    })
    expect(edition2.edition.id).toBe('P1-勘误2')

    // 原已放行的投递单保留可核对；同一回单下新建的同号投递单接续安排。
    const orders = listDeliveryOrders()
    const yiOrder = orders.find((order) => order.editionId === edition2.edition.id)!
    expect(yiOrder.status).toBe('待投递')
    // 印务员领到的乙稿明确取代甲稿。
    expect(edition2.proofs[0].replacesErrataId).toBe(jia.id)
    expect(edition2.proofs[0].body).toBe('乙稿勘误')

    // 甲稿旧印次现在不能再作为投递依据。
    expect(describeProofValidity(jiaProof).usable).toBe(false)
    expect(describeProofValidity(edition2.proofs[0]).usable).toBe(true)
  })

  it('待置换夹页复核：未复核前出库被暂停，复核后才可放行', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const jia = registerErrata({ paper: 'P2', number: '4', body: '甲', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(jia.id)
    const first = issueEdition({ editionId: 'P2-勘误1', paper: 'P2', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([jia.id])) })
    // 不放行，保持待投递，再确认乙稿。
    const yi = registerErrata({ paper: 'P2', number: '4', body: '乙', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(yi.id)
    issueEdition({ editionId: 'P2-勘误2', paper: 'P2', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([yi.id])) })

    const oldOrder = listDeliveryOrders().find((order) => order.id === first.orders[0].id)!
    expect(oldOrder.status).toBe('待置换夹页复核')
    // 出库班没看新版文件、凭甲稿投递单尝试放行 → 必须暂停。
    expect(() => attemptDelivery(oldOrder.id)).toThrow('暂停照甲出库')
    // 印务员撤换乙夹页并复核 → 接续原待投递安排。
    expect(completeInsertSwap(oldOrder.id).status).toBe('待投递')
    expect(attemptDelivery(oldOrder.id).status).toBe('已放行')
  })
})

describe('整卷新版交付', () => {
  it('整卷换发撤下原待投递单并留下新版领件，原单不能凭甲出库', () => {
    registerProof({ paper: 'P3', number: '1', body: '原卷1', audience: '考生', note: '内部备注' })
    markProof(listProofs()[0].id, '准印')
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[1])
    const jia = registerErrata({ paper: 'P3', number: '1', body: '甲稿', school: batch.school, redNote: '红笔' }, batch.id)
    confirmErrata(jia.id)
    const first = issueEdition({ editionId: 'P3-勘误1', paper: 'P3', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([jia.id])) })

    const yi = registerErrata({ paper: 'P3', number: '1', body: '乙稿', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(yi.id)

    const full = issueEdition({
      editionId: suggestEditionId('P3', '整卷'),
      paper: 'P3',
      mode: '整卷',
      plans: planFullPaperProofs(listProofs(), listErrata(), 'P3'),
    })
    expect(full.edition.id).toBe('P3-整卷1')
    expect(full.proofs[0].body).toBe('乙稿')

    const oldOrder = listDeliveryOrders().find((order) => order.id === first.orders[0].id)!
    expect(oldOrder.status).toBe('已撤下转新版')
    expect(oldOrder.replacedByOrderId).toBe(full.orders[0].id)
    expect(() => attemptDelivery(oldOrder.id)).toThrow('已撤下转新版')
    // 新版整卷可正常放行。
    expect(attemptDelivery(full.orders[0].id).status).toBe('已放行')
    // 旧印次仍可打开核对。
    expect(proofsOfEdition('P3-勘误1')[0].body).toBe('甲稿')
  })

  it('同批只剩一题未办妥时，不会把两次同号更正同时当成有效', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const a = registerErrata({ paper: 'P4', number: '1', body: '甲', school: batch.school, redNote: '' }, batch.id)
    const b = registerErrata({ paper: 'P4', number: '1', body: '乙', school: batch.school, redNote: '' }, batch.id)
    const other = registerErrata({ paper: 'P4', number: '2', body: '另一题', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(a.id)
    confirmErrata(other.id)
    // b 还没确认：有效集合里第1题只有甲，且只有一题未办妥不影响其它题。
    const available = availableCorrectionsForPrint(listErrata(), 'P4', new Set())
    expect(available.filter((entry) => entry.number === '1')).toHaveLength(1)
    confirmErrata(b.id)
    const after = availableCorrectionsForPrint(listErrata(), 'P4', new Set())
    expect(after.filter((entry) => entry.number === '1')).toHaveLength(1)
    expect(after.find((entry) => entry.number === '1')?.body).toBe('乙')
  })
})

describe('印次不可覆盖与快照稳定', () => {
  it('同名印次不能重复签发', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const entry = registerErrata({ paper: 'P5', number: '1', body: 'x', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(entry.id)
    const plans = planErrataProofs(listErrata(), new Set([entry.id]))
    issueEdition({ editionId: 'FIXED', paper: 'P5', mode: '勘误', plans })
    expect(() => issueEdition({ editionId: 'FIXED', paper: 'P5', mode: '勘误', plans })).toThrow('已存在')
  })

  it('重新领取同一印次题号与正文对应不变', () => {
    const batch = createBatch('批次', VIRTUAL_SCHOOLS[0])
    const entry = registerErrata({ paper: 'P6', number: '7', body: '稳定正文', school: batch.school, redNote: '' }, batch.id)
    confirmErrata(entry.id)
    const edition = issueEdition({ editionId: 'P6-勘误1', paper: 'P6', mode: '勘误', plans: planErrataProofs(listErrata(), new Set([entry.id])) })
    claimProof(edition.proofs[0].id)
    claimProof(edition.proofs[0].id)
    const proof = proofsOfEdition('P6-勘误1')[0]
    expect(proof.number).toBe('7')
    expect(proof.body).toBe('稳定正文')
    expect(claimsOfProof(proof.id)).toHaveLength(2)
  })
})
