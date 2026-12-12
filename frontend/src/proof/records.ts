import { readStore, writeStore } from './storage'

export type Audience = '考生' | '内部'
export type ProofStatus = '待校' | '准印' | '退回'

export interface ProofInput {
  paper: string
  number: string
  body: string
  audience: Audience
  note: string
}

export interface Proof extends ProofInput {
  id: string
  status: ProofStatus
  enteredAt: string
}

export const PROOF_STORAGE_KEY = 'exam-proof-desk:print-proof-v1'

export function listProofs(): Proof[] {
  return readStore<Proof[]>(PROOF_STORAGE_KEY, [])
}

function saveProofs(proofs: Proof[]): void {
  writeStore(PROOF_STORAGE_KEY, proofs)
}

export function registerProof(input: ProofInput): Proof {
  const proof: Proof = {
    ...input,
    paper: input.paper.trim(),
    number: input.number.trim(),
    id: crypto.randomUUID(),
    status: '待校',
    enteredAt: new Date().toISOString(),
  }
  if (!proof.paper || !proof.number || !proof.body.trim()) {
    throw new Error('请输入试卷号、题号和校样正文')
  }
  saveProofs([...listProofs(), proof])
  return proof
}

export function markProof(id: string, status: Exclude<ProofStatus, '待校'>): void {
  const proofs = listProofs()
  const proof = proofs.find((entry) => entry.id === id)
  if (!proof) throw new Error('找不到该份校样')
  proof.status = status
  saveProofs(proofs)
}

// 同一试卷、同一题号的考生校样可能被登记多份；下载时只保留最近一次准印的正文，
// 避免考生校样出现两个相同题号。
export function latestApprovedByNumber(proofs: Proof[]): Map<string, Proof> {
  const chosen = new Map<string, Proof>()
  for (const proof of proofs) {
    if (proof.audience !== '考生' || proof.status !== '准印') continue
    const key = `${proof.paper}::${proof.number}`
    const current = chosen.get(key)
    if (!current || proof.enteredAt >= current.enteredAt) chosen.set(key, proof)
  }
  return chosen
}
