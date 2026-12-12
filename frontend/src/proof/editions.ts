import type { IssueMode } from './errata'
import { listErrata } from './errata'
import { readStore, writeStore } from './storage'
import type { DeliveryStatus, PlannedProof } from './workflow'
import { nextStatusForPriorOrders } from './workflow'

export interface IssuedProof {
  id: string
  editionId: string
  paper: string
  number: string
  body: string
  mode: IssueMode
  errataId: string | null
  replacesErrataId: string | null
  issuedAt: string
}

export interface DeliveryOrder {
  id: string
  paper: string
  number: string
  editionId: string
  issuedProofId: string
  errataId: string | null
  status: DeliveryStatus
  mode: IssueMode
  // 整卷换发时指向新版投递单；同印次换夹页时记录复核轨迹。
  replacedByOrderId: string | null
  supersededEditionId: string | null
  createdAt: string
  updatedAt: string
}

export interface PrintClaim {
  id: string
  issuedProofId: string
  editionId: string
  paper: string
  number: string
  claimedAt: string
}

export interface Edition {
  id: string
  paper: string
  mode: IssueMode
  createdAt: string
}

export const EDITION_KEY = 'exam-proof-desk:editions-v1'
export const ISSUED_KEY = 'exam-proof-desk:issued-proofs-v1'
export const DELIVERY_KEY = 'exam-proof-desk:delivery-orders-v1'
export const CLAIM_KEY = 'exam-proof-desk:print-claims-v1'

function load<T>(key: string): T[] {
  return readStore<T[]>(key, [])
}
function save<T>(key: string, rows: T[]): void {
  writeStore(key, rows)
}

export const listEditions = (): Edition[] => load<Edition>(EDITION_KEY)
export const listIssuedProofs = (): IssuedProof[] => load<IssuedProof>(ISSUED_KEY)
export const listDeliveryOrders = (): DeliveryOrder[] => load<DeliveryOrder>(DELIVERY_KEY)
export const listClaims = (): PrintClaim[] => load<PrintClaim>(CLAIM_KEY)

export function proofsOfEdition(editionId: string): IssuedProof[] {
  return listIssuedProofs().filter((proof) => proof.editionId === editionId)
}

export function suggestEditionId(paper: string, mode: IssueMode): string {
  const samePaper = listEditions().filter((edition) => edition.paper === paper)
  if (mode === '勘误') {
    const seq = samePaper.filter((edition) => edition.mode === '勘误').length + 1
    return `${paper}-勘误${seq}`
  }
  const seq = samePaper.filter((edition) => edition.mode === '整卷').length + 1
  return `${paper}-整卷${seq}`
}

export interface IssueResult {
  edition: Edition
  proofs: IssuedProof[]
  orders: DeliveryOrder[]
}

// 签发一次交付：落印次、考生校样快照、投递单，并按办理方式接续原待投递安排。
export function issueEdition(params: {
  editionId: string
  paper: string
  mode: IssueMode
  plans: PlannedProof[]
}): IssueResult {
  const editionId = params.editionId.trim()
  if (!editionId) throw new Error('请填写印次编号')
  if (!params.plans.length) throw new Error('本次没有可签发的校样')
  if (listEditions().some((edition) => edition.id === editionId)) {
    throw new Error('该印次编号已存在，已签发印次不会被覆盖')
  }
  const now = new Date().toISOString()
  const edition: Edition = { id: editionId, paper: params.paper, mode: params.mode, createdAt: now }
  save(EDITION_KEY, [...listEditions(), edition])

  const proofs: IssuedProof[] = params.plans.map((plan) => ({
    id: crypto.randomUUID(),
    editionId,
    paper: params.paper,
    number: plan.number,
    body: plan.body,
    mode: params.mode,
    errataId: plan.errataId,
    replacesErrataId: plan.replacesErrataId,
    issuedAt: now,
  }))
  save(ISSUED_KEY, [...listIssuedProofs(), ...proofs])

  const newOrders: DeliveryOrder[] = proofs.map((proof) => ({
    id: crypto.randomUUID(),
    paper: proof.paper,
    number: proof.number,
    editionId,
    issuedProofId: proof.id,
    errataId: proof.errataId,
    status: '待投递',
    mode: params.mode,
    replacedByOrderId: null,
    supersededEditionId: null,
    createdAt: now,
    updatedAt: now,
  }))

  const priorOrders = listDeliveryOrders()
  const successorStatus = nextStatusForPriorOrders(params.mode)
  const newOrderByNumber = new Map(newOrders.map((order) => [`${order.paper}::${order.number}`, order]))
  for (const order of priorOrders) {
    const successor = newOrderByNumber.get(`${order.paper}::${order.number}`)
    if (!successor) continue
    if (order.status === '已放行' || order.status === '已撤下转新版') continue
    order.status = successorStatus
    order.updatedAt = now
    if (params.mode === '整卷') {
      // 原待投递单撤下，留下对应的新版领件并转给新版投递单。
      order.supersededEditionId = order.editionId
      order.replacedByOrderId = successor.id
    }
  }
  save(DELIVERY_KEY, [...priorOrders, ...newOrders])
  return { edition, proofs, orders: newOrders }
}

// 印务员凭回单领件：同一印次重领时题号与正文对应不变（快照不可变），仅新增一条领取记录。
export function claimProof(issuedProofId: string): PrintClaim {
  const proof = listIssuedProofs().find((entry) => entry.id === issuedProofId)
  if (!proof) throw new Error('找不到该印次的考生校样')
  const claim: PrintClaim = {
    id: crypto.randomUUID(),
    issuedProofId,
    editionId: proof.editionId,
    paper: proof.paper,
    number: proof.number,
    claimedAt: new Date().toISOString(),
  }
  save(CLAIM_KEY, [...listClaims(), claim])
  return claim
}

export function claimsOfProof(issuedProofId: string): PrintClaim[] {
  return listClaims().filter((claim) => claim.issuedProofId === issuedProofId)
}

// 出库班从原待投递记录实际办理：拦截状态不允许的甲稿出库。
export function attemptDelivery(orderId: string): DeliveryOrder {
  const orders = listDeliveryOrders()
  const order = orders.find((entry) => entry.id === orderId)
  if (!order) throw new Error('找不到该投递单')
  if (order.status !== '待投递') {
    throw new Error(
      order.status === '待置换夹页复核'
        ? '暂停照甲出库：请先撤掉甲夹页、换好乙夹页并完成置换复核'
        : order.status === '已撤下转新版'
          ? '原投递单已撤下转新版，不能凭甲稿出库'
          : '该投递单已放行',
    )
  }
  order.status = '已放行'
  order.updatedAt = new Date().toISOString()
  save(DELIVERY_KEY, orders)
  return order
}

// 同印次换夹页复核：乙稿夹页换好后复核通过，原待投递安排接续放行原卷。
export function completeInsertSwap(orderId: string): DeliveryOrder {
  const orders = listDeliveryOrders()
  const order = orders.find((entry) => entry.id === orderId)
  if (!order) throw new Error('找不到该投递单')
  if (order.status !== '待置换夹页复核') {
    throw new Error('只有等待置换夹页复核的投递单才能办理复核')
  }
  order.status = '待投递'
  order.updatedAt = new Date().toISOString()
  save(DELIVERY_KEY, orders)
  return order
}

// 整卷换发：撤下原投递单并关联新版投递单。
export function swapToNewEdition(oldOrderId: string, newOrderId: string): DeliveryOrder {
  const orders = listDeliveryOrders()
  const oldOrder = orders.find((entry) => entry.id === oldOrderId)
  const newOrder = orders.find((entry) => entry.id === newOrderId)
  if (!oldOrder || !newOrder) throw new Error('找不到对应投递单')
  oldOrder.status = '已撤下转新版'
  oldOrder.replacedByOrderId = newOrderId
  oldOrder.updatedAt = new Date().toISOString()
  save(DELIVERY_KEY, orders)
  return oldOrder
}

// 让持有甲稿勘误的人识别它对应的旧印次及当前效力。
export function describeProofValidity(proof: IssuedProof): { label: string; usable: boolean } {
  const supersededErrata = proof.errataId
    ? listErrata().some((entry) => entry.id === proof.errataId && entry.status === '已取代')
    : false
  const orders = listDeliveryOrders().filter((order) => order.issuedProofId === proof.id)
  const blockedOrder = orders.some(
    (order) => order.status === '待置换夹页复核' || order.status === '已撤下转新版',
  )
  if (supersededErrata || blockedOrder) {
    return {
      label: `旧印次 ${proof.editionId} 的勘误，已被后续确认稿取代，不能再作为投递依据`,
      usable: false,
    }
  }
  return { label: `印次 ${proof.editionId} 的有效考生校样`, usable: true }
}
