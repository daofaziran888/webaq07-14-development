import { sanitizeProofHTML } from './content'
import { latestApprovedByNumber, type Proof } from './records'

// 同卷同题号登记多份并分别准印时，只保留最近一次准印的正文，避免考生校样出现两个相同题号。
export function printableProofs(proofs: Proof[], paper: string): Proof[] {
  const chosen = latestApprovedByNumber(proofs)
  return [...chosen.entries()]
    .filter(([key]) => key.startsWith(`${paper}::`))
    .map(([, proof]) => proof)
    .sort((a, b) => a.number.localeCompare(b.number, 'zh-CN', { numeric: true }))
}

export function buildPrintDocument(proofs: Proof[], paper: string, doc: Document = window.document): string {
  const document = doc.implementation.createHTMLDocument(`考生校样 ${paper}`)
  const heading = document.createElement('h1')
  heading.textContent = `考生校样 ${paper}`
  document.body.append(heading)
  for (const proof of printableProofs(proofs, paper)) {
    const section = document.createElement('section')
    const number = document.createElement('h2')
    number.textContent = `第 ${proof.number} 题`
    const body = document.createElement('div')
    body.innerHTML = sanitizeProofHTML(proof.body, document)
    section.append(number, body)
    document.body.append(section)
  }
  document.documentElement.lang = 'zh-CN'
  return '<!doctype html>\n' + document.documentElement.outerHTML
}

export function downloadPrintDocument(proofs: Proof[], paper: string): void {
  const url = URL.createObjectURL(new Blob([buildPrintDocument(proofs, paper)], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `proof-${paper}.html`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
