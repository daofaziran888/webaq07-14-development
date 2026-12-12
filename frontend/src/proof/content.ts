// 考生版只允许白名单内的排版标签；红笔备注、装饰样式（style、class、span 等）一律剥离。
const PAPER_TAGS = new Set(['P', 'BR', 'EM', 'STRONG', 'OL', 'UL', 'LI'])
// 这些元素连同其子树整体丢弃，避免脚本内容、样式表文本混入考生版。
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED'])
const TEXT_NODE = 3
const ELEMENT_NODE = 1

export function proofBodyInto(source: string, doc: Document): DocumentFragment {
  const input = doc.createElement('template')
  input.innerHTML = source

  function copy(parent: Node, output: Node): void {
    for (const node of parent.childNodes) {
      if (node.nodeType === TEXT_NODE) {
        output.appendChild(doc.createTextNode(node.textContent ?? ''))
        continue
      }
      if (node.nodeType !== ELEMENT_NODE) continue
      const element = node as Element
      if (DROP_TAGS.has(element.tagName)) continue
      if (PAPER_TAGS.has(element.tagName)) {
        const created = doc.createElement(element.tagName.toLowerCase())
        copy(element, created)
        output.appendChild(created)
      } else {
        // 非白名单元素（span、带样式的标记、红笔装饰等）只保留其文本内容。
        copy(element, output)
      }
    }
  }

  const safe = doc.createDocumentFragment()
  copy(input.content, safe)
  return safe
}

export function proofBody(source: string): DocumentFragment {
  return proofBodyInto(source, window.document)
}

export function proofHTML(source: string): string {
  const wrapper = document.createElement('div')
  wrapper.append(proofBody(source))
  return wrapper.innerHTML
}

// 可注入文档对象的纯净化版本，供非浏览器环境（测试/构建脚本）复用同一套白名单规则。
export function sanitizeProofHTML(source: string, doc: Document): string {
  const wrapper = doc.createElement('div')
  wrapper.append(proofBodyInto(source, doc))
  return wrapper.innerHTML
}
