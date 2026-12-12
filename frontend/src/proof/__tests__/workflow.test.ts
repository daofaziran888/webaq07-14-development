import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { sanitizeProofHTML } from '@/proof/content'
import { buildEditionDocument } from '@/proof/document'
import type { IssuedProof } from '@/proof/editions'
import type { Proof } from '@/proof/records'
import { latestApprovedByNumber } from '@/proof/records'
import {
  availableCorrectionsForPrint,
  blockReasonForStatus,
  issuedErrataIdSet,
  nextStatusForPriorOrders,
  planErrataProofs,
  planFullPaperProofs,
} from '@/proof/workflow'
import type { Errata } from '@/proof/errata'

function makeErrata(partial: Partial<Errata> & Pick<Errata, 'id' | 'paper' | 'number' | 'body' | 'status'>): Errata {
  return {
    school: '南岭实验学校',
    batchId: 'batch',
    redNote: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    confirmedAt: null,
    replacedById: null,
    ...partial,
  }
}

function makeProof(partial: Partial<Proof> & Pick<Proof, 'id' | 'paper' | 'number' | 'body'>): Proof {
  return {
    audience: '考生',
    note: '',
    status: '准印',
    enteredAt: '2026-12-01T00:00:00.000Z',
    ...partial,
  }
}

describe('同卷同题号去重', () => {
  it('同号两份准印考生校样只保留最近登记的一段正文', () => {
    const proofs = [
      makeProof({ id: 'p1', paper: 'P1', number: '3', body: '甲正文', enteredAt: '2026-12-01T00:00:00.000Z' }),
      makeProof({ id: 'p2', paper: 'P1', number: '3', body: '乙正文', enteredAt: '2026-12-02T00:00:00.000Z' }),
    ]
    const chosen = latestApprovedByNumber(proofs)
    expect(chosen.size).toBe(1)
    expect(chosen.get('P1::3')?.body).toBe('乙正文')
  })

  it('退回稿和内部稿不进入准印范围', () => {
    const proofs = [
      makeProof({ id: 'p1', paper: 'P1', number: '1', body: '准印稿', status: '准印' }),
      makeProof({ id: 'p2', paper: 'P1', number: '2', body: '退回稿', status: '退回' }),
      makeProof({ id: 'p3', paper: 'P1', number: '3', body: '内部稿', audience: '内部', status: '准印' }),
    ]
    const chosen = latestApprovedByNumber(proofs)
    expect([...chosen.keys()]).toEqual(['P1::1'])
  })
})

describe('印务窗口可用校样范围', () => {
  const errata: Errata[] = [
    makeErrata({ id: 'c1', paper: 'P1', number: '1', body: '甲', status: '已确认', confirmedAt: '2026-12-01T00:00:00.000Z' }),
    makeErrata({ id: 'c2', paper: 'P1', number: '1', body: '乙', status: '已确认', confirmedAt: '2026-12-03T00:00:00.000Z', replacedById: null }),
    makeErrata({ id: 'c1b', paper: 'P1', number: '1', body: '甲旧', status: '已取代', confirmedAt: '2026-12-01T00:00:00.000Z', replacedById: 'c2' }),
    makeErrata({ id: 'c3', paper: 'P1', number: '2', body: '待确认稿', status: '待确认' }),
    makeErrata({ id: 'c4', paper: 'P2', number: '9', body: '别的卷', status: '已确认', confirmedAt: '2026-12-01T00:00:00.000Z' }),
  ]

  it('只返回本卷有效且未签发的更正，未确认同号稿不算可领件', () => {
    const available = availableCorrectionsForPrint(errata, 'P1', new Set())
    expect(available.map((entry) => entry.id).sort()).toEqual(['c2'])
  })

  it('同批一条已确认、另一条未确认时，未确认同号稿不得被另一入口当成可领件', () => {
    const available = availableCorrectionsForPrint(errata, 'P1', new Set(['c2']))
    expect(available).toHaveLength(0)
  })

  it('已签发的更正不再出现在可用范围', () => {
    const available = availableCorrectionsForPrint(errata, 'P1', issuedErrataIdSet([{ errataId: 'c2' }]))
    expect(available).toHaveLength(0)
  })

  it('计划勘误印次时未确认或已取代的稿件被拒绝', () => {
    expect(() => planErrataProofs(errata, new Set(['c3']))).toThrow()
    expect(() => planErrataProofs(errata, new Set(['c1b']))).toThrow()
  })

  it('勘误计划记录被取代的甲稿，便于换夹页核对', () => {
    const plans = planErrataProofs(errata, new Set(['c2']))
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({ number: '1', body: '乙', errataId: 'c2', replacesErrataId: 'c1b' })
  })
})

describe('整卷计划', () => {
  it('以准印校样为底并逐题用有效更正替换，题号不重复', () => {
    const proofs = [
      makeProof({ id: 'p1', paper: 'P1', number: '1', body: '原1', status: '准印' }),
      makeProof({ id: 'p2', paper: 'P1', number: '2', body: '原2', status: '准印' }),
    ]
    const errata = [
      makeErrata({ id: 'c1', paper: 'P1', number: '1', body: '更正1', status: '已确认', confirmedAt: '2026-12-03T00:00:00.000Z' }),
    ]
    const plans = planFullPaperProofs(proofs, errata, 'P1')
    expect(plans.map((plan) => plan.number)).toEqual(['1', '2'])
    expect(plans[0].body).toBe('更正1')
    expect(plans[0].errataId).toBe('c1')
    expect(plans[1].body).toBe('原2')
  })

  it('同号两段更正最多保留一段获得确认的正文', () => {
    const errata: Errata[] = [
      makeErrata({ id: 'a', paper: 'P1', number: '5', body: '甲', status: '已取代', confirmedAt: '2026-12-01T00:00:00.000Z', replacedById: 'b' }),
      makeErrata({ id: 'b', paper: 'P1', number: '5', body: '乙', status: '已确认', confirmedAt: '2026-12-02T00:00:00.000Z' }),
    ]
    const plans = planFullPaperProofs([], errata, 'P1')
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({ number: '5', body: '乙' })
  })
})

describe('投递拦截规则', () => {
  it('待置换夹页复核与已撤下转新版都不允许照甲出库', () => {
    expect(blockReasonForStatus('待投递')).toBeNull()
    expect(blockReasonForStatus('待置换夹页复核')).toContain('暂停照甲出库')
    expect(blockReasonForStatus('已撤下转新版')).toContain('不能再凭甲稿出库')
  })

  it('勘误接续原待投递为换夹页复核，整卷为撤下转新版', () => {
    expect(nextStatusForPriorOrders('勘误')).toBe('待置换夹页复核')
    expect(nextStatusForPriorOrders('整卷')).toBe('已撤下转新版')
  })
})

describe('考生版 HTML 净化', () => {
  function dom(): { document: Document } {
    return new JSDOM('<!doctype html><html><body></body></html>').window as unknown as { document: Document }
  }

  it('剥离红笔装饰样式与非白名单标签，仅保留排版标签和文本', () => {
    const source =
      '<p>正文一</p><p style="color:red" class="red-pen">红笔备注<span style="background:yellow">高亮</span></p><strong>强调</strong><script>alert(1)</script>'
    const html = sanitizeProofHTML(source, dom().document)
    expect(html).not.toContain('style')
    expect(html).not.toContain('class')
    expect(html).not.toContain('span')
    expect(html).not.toContain('script')
    expect(html).not.toContain('alert')
    expect(html).toContain('红笔备注')
    expect(html).toContain('<strong>强调</strong>')
  })

  it('印次文档只呈现准印正文与纯文本提示，不含装饰样式', () => {
    const { document } = dom()
    const proofs: IssuedProof[] = [
      {
        id: 'i1',
        editionId: 'P1-勘误1',
        paper: 'P1',
        number: '1',
        body: '<p style="color:red">乙稿正文<em>斜体</em></p>',
        mode: '勘误',
        errataId: 'c2',
        replacesErrataId: 'c1',
        issuedAt: '2026-12-03T00:00:00.000Z',
      },
    ]
    const html = buildEditionDocument('P1-勘误1', 'P1', proofs, document)
    expect(html).not.toContain('style=')
    expect(html).not.toContain('class=')
    expect(html).toContain('乙稿正文')
    expect(html).toContain('<em>斜体</em>')
    expect(html).toContain('取代此前甲稿勘误')
  })
})
