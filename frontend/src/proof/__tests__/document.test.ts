// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { buildEditionDocument, deliveryStatusNotice } from '@/proof/document'
import type { IssuedProof } from '@/proof/editions'

function freshDocument(): Document {
  return new JSDOM('<!doctype html><html><body></body></html>').window.document
}

describe('签发考生版 HTML 呈现规则', () => {
  it('再次签发的考生版只呈现准印正文，预览与 HTML 都不含旧稿装饰样式', () => {
    const document = freshDocument()
    const proofs: IssuedProof[] = [
      {
        id: 'i1',
        editionId: 'P1-勘误2',
        paper: 'P1',
        number: '3',
        // 红笔装饰、内联样式、span 高亮、class 都必须被剥离。
        body: '<p style="color:red" class="red">乙稿正文<span style="background:#ff0">重点</span><strong>保留</strong></p>',
        mode: '勘误',
        errataId: 'yi',
        replacesErrataId: 'jia',
        issuedAt: '2026-12-03T00:00:00.000Z',
      },
    ]
    const html = buildEditionDocument('P1-勘误2', 'P1', proofs, document)

    expect(html).toContain('乙稿正文')
    expect(html).toContain('重点')
    expect(html).toContain('<strong>保留</strong>')
    // 不含任何旧稿装饰。
    expect(html).not.toMatch(/\s(style|class)\s*=/)
    expect(html).not.toContain('<span')
    expect(html).not.toContain('red')
    // 同号只保留一段正文：只有一个 section、一个题号。
    expect(html.match(/第 3 题/g)).toHaveLength(1)
    expect(html.match(/<section/g)).toHaveLength(1)
    // 取代提示以纯文本出现，让持甲稿者认出旧印次。
    expect(html).toContain('取代此前甲稿勘误')
    expect(html).toContain('甲稿不得再作为投递依据')
  })

  it('整卷新版带换发提示，且脚本等危险内容不进入 HTML', () => {
    const document = freshDocument()
    const proofs: IssuedProof[] = [
      {
        id: 'i2',
        editionId: 'P3-整卷1',
        paper: 'P3',
        number: '1',
        body: '<p>新版正文</p><script>window.x=1</script><style>.a{color:red}</style>',
        mode: '整卷',
        errataId: 'yi',
        replacesErrataId: null,
        issuedAt: '2026-12-03T00:00:00.000Z',
      },
    ]
    const html = buildEditionDocument('P3-整卷1', 'P3', proofs, document)
    expect(html).toContain('新版正文')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('window.x')
    expect(html).not.toContain('<style')
    expect(html).toContain('完整新版整卷')
  })

  it('投递状态提示文案覆盖四种状态', () => {
    expect(deliveryStatusNotice('待投递')).toContain('可按本投递单放行')
    expect(deliveryStatusNotice('待置换夹页复核')).toContain('暂停照甲出库')
    expect(deliveryStatusNotice('已撤下转新版')).toContain('不能再凭甲稿出库')
    expect(deliveryStatusNotice('已放行')).toBe('已放行')
  })
})
