import { buildEditionDocument } from './document'
import type { IssuedProof } from './editions'

export function downloadEditionDocument(editionId: string, paper: string, proofs: IssuedProof[]): void {
  const html = buildEditionDocument(editionId, paper, proofs, window.document)
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `proof-${editionId}.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
