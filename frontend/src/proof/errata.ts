import { readStore, writeStore } from './storage'

export type CorrectionStatus = '待确认' | '已确认' | '已取代'
export type IssueMode = '勘误' | '整卷'

export interface ErrataInput {
  paper: string
  number: string
  body: string
  school: string
  redNote: string
}

export interface Errata extends ErrataInput {
  id: string
  batchId: string
  status: CorrectionStatus
  createdAt: string
  confirmedAt: string | null
  // 同号新稿确认后，被取代的旧稿记录在此，便于旧批次核对与投递拦截。
  replacedById: string | null
}

export interface CorrectionBatch {
  id: string
  name: string
  school: string
  createdAt: string
}

export const ERRATA_STORAGE_KEY = 'exam-proof-desk:errata-v1'
export const BATCH_STORAGE_KEY = 'exam-proof-desk:errata-batch-v1'

// 两所虚拟学校，批量办理错字更正时使用。
export const VIRTUAL_SCHOOLS = ['南岭实验学校', '云汀外国语学校'] as const

export function listBatches(): CorrectionBatch[] {
  return readStore<CorrectionBatch[]>(BATCH_STORAGE_KEY, [])
}

function saveBatches(batches: CorrectionBatch[]): void {
  writeStore(BATCH_STORAGE_KEY, batches)
}

export function createBatch(name: string, school: string): CorrectionBatch {
  const batch: CorrectionBatch = {
    id: crypto.randomUUID(),
    name: name.trim() || `更正批次 ${new Date().toLocaleString('zh-CN')}`,
    school: school.trim(),
    createdAt: new Date().toISOString(),
  }
  if (!batch.school) throw new Error('请选择办理学校')
  saveBatches([...listBatches(), batch])
  return batch
}

export function listErrata(): Errata[] {
  return readStore<Errata[]>(ERRATA_STORAGE_KEY, [])
}

function saveErrata(errata: Errata[]): void {
  writeStore(ERRATA_STORAGE_KEY, errata)
}

export function registerErrata(input: ErrataInput, batchId: string): Errata {
  if (!listBatches().some((batch) => batch.id === batchId)) {
    throw new Error('请先选择一个更正批次')
  }
  const entry: Errata = {
    paper: input.paper.trim(),
    number: input.number.trim(),
    body: input.body.trim(),
    school: input.school.trim(),
    redNote: input.redNote,
    id: crypto.randomUUID(),
    batchId,
    status: '待确认',
    createdAt: new Date().toISOString(),
    confirmedAt: null,
    replacedById: null,
  }
  if (!entry.paper || !entry.number || !entry.body) {
    throw new Error('请输入试卷号、题号和更正正文')
  }
  saveErrata([...listErrata(), entry])
  return entry
}

// 校对组确认一段更正。同一试卷同一题号若此前已有确认稿，旧稿转为「已取代」，
// 任何印次最多只保留一段获得确认的正文。
export function confirmErrata(id: string): Errata {
  const all = listErrata()
  const target = all.find((entry) => entry.id === id)
  if (!target) throw new Error('找不到该条更正')
  if (target.status === '已确认') return target
  for (const entry of all) {
    if (
      entry.id !== id &&
      entry.paper === target.paper &&
      entry.number === target.number &&
      entry.status === '已确认'
    ) {
      entry.status = '已取代'
      entry.replacedById = id
    }
  }
  target.status = '已确认'
  target.confirmedAt = new Date().toISOString()
  target.replacedById = null
  saveErrata(all)
  return target
}

export function rejectErrata(id: string): void {
  const all = listErrata()
  const target = all.find((entry) => entry.id === id)
  if (!target) throw new Error('找不到该条更正')
  if (target.status === '已确认') throw new Error('已确认的更正不能退回，请改由新稿取代')
  saveErrata(all.filter((entry) => entry.id !== id))
}

// 当前仍然有效（已确认且未被同号新稿取代）的更正，按试卷+题号去重。
// 确认新稿时旧稿会被置为「已取代」，因此有效集合里同号最多只剩一段；
// 若异常情况下同号存在多段有效稿，保留最近确认的一段。
export function effectiveCorrections(errata: Errata[]): Errata[] {
  const chosen = new Map<string, Errata>()
  for (const entry of errata) {
    if (entry.status !== '已确认') continue
    const key = `${entry.paper}::${entry.number}`
    const current = chosen.get(key)
    if (!current || (entry.confirmedAt ?? '') >= (current.confirmedAt ?? '')) {
      chosen.set(key, entry)
    }
  }
  return [...chosen.values()]
}
