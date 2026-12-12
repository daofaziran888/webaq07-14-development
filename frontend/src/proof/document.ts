import { sanitizeProofHTML } from './content'
import type { IssuedProof } from './editions'
import type { DeliveryStatus } from './workflow'

export interface DocumentSection {
  number: string
  body: string
  // 考生版正文之外的效力提示（例如取代甲稿），以普通文本段落呈现，不含装饰样式。
  notices?: string[]
}

function appendSections(doc: Document, title: string, sections: DocumentSection[]): Document {
  const heading = doc.createElement('h1')
  heading.textContent = title
  doc.body.append(heading)
  for (const section of sections) {
    const block = doc.createElement('section')
    const number = doc.createElement('h2')
    number.textContent = `第 ${section.number} 题`
    const body = doc.createElement('div')
    body.innerHTML = sanitizeProofHTML(section.body, doc)
    block.append(number, body)
    for (const notice of section.notices ?? []) {
      const paragraph = doc.createElement('p')
      paragraph.textContent = notice
      block.append(paragraph)
    }
    doc.body.append(block)
  }
  doc.documentElement.lang = 'zh-CN'
  return doc
}

// 印次考生校样 HTML：只呈现准印考生正文与纯文本效力提示，不含红笔备注或装饰样式。
export function buildEditionDocument(
  editionId: string,
  paper: string,
  proofs: IssuedProof[],
  doc: Document,
): string {
  const sections: DocumentSection[] = proofs.map((proof) => ({
    number: proof.number,
    body: proof.body,
    notices: proof.replacesErrataId
      ? [`本勘误对应旧印次 ${editionId} 的同题前稿，现明确取代此前甲稿勘误；甲稿不得再作为投递依据。`]
      : proof.mode === '整卷'
        ? ['本件为完整新版整卷，原待投递单已撤下，请按新版换发。']
        : undefined,
  }))
  const built = appendSections(doc, `考生校样 ${paper}（印次 ${editionId}）`, sections)
  return '<!doctype html>\n' + built.documentElement.outerHTML
}

export function deliveryStatusNotice(status: DeliveryStatus): string {
  switch (status) {
    case '待投递':
      return '待投递：可按本投递单放行'
    case '待置换夹页复核':
      return '暂停照甲出库：等待撤换乙稿夹页并复核'
    case '已撤下转新版':
      return '已撤下转新版：不能再凭甲稿出库'
    case '已放行':
      return '已放行'
  }
}
