<template>
  <div class="proof-tab">
    <p class="page-desc">印务窗口按试卷展示本次更正可用的校样范围：只有已确认且未被取代、未签发的更正可领；未确认同号稿不会出现。</p>

    <form class="filter-bar" @submit.prevent="refreshScope">
      <label class="filter-item"><span>办理试卷号</span>
        <select v-model="paper" required>
          <option disabled value="">选择试卷</option>
          <option v-for="item in papers" :key="item">{{ item }}</option>
        </select>
      </label>
      <button class="btn" type="submit">刷新可用范围</button>
    </form>

    <p v-if="paper" class="status-line" aria-live="polite">本卷当前 {{ available.length }} 条更正可领（待确认、已取代、已签发均不计入）</p>
    <div class="table-scroll"><table class="data-table">
      <thead><tr><th>选择</th><th>题号</th><th>可领正文</th><th>学校</th><th>确认时间</th><th>说明</th></tr></thead>
      <tbody>
        <tr v-for="item in available" :key="item.id">
          <td><input type="checkbox" :value="item.id" v-model="selected"></td>
          <td>{{ item.number }}</td><td><div class="proof-preview" v-html="proofHTML(item.body)" /></td>
          <td>{{ item.school }}</td><td>{{ formatTime(item.confirmedAt) }}</td>
          <td>{{ supersedeNote(item.id) }}</td>
        </tr>
        <tr v-if="paper && !available.length"><td colspan="6" class="empty-state">本卷暂无可领更正（可能尚未确认或已全部签发）</td></tr>
      </tbody>
    </table></div>

    <form class="filter-bar" @submit.prevent="issue('勘误')">
      <label class="filter-item"><span>勘误印次编号</span><input v-model.trim="errataEditionId" :placeholder="suggestedErrataId"></label>
      <button class="btn primary" type="submit" :disabled="!selected.length">签发勘误印次（同印次换夹页）</button>
    </form>
    <form class="filter-bar" @submit.prevent="issue('整卷')">
      <label class="filter-item"><span>整卷印次编号</span><input v-model.trim="fullEditionId" :placeholder="suggestedFullId"></label>
      <button class="btn primary" type="submit" :disabled="!paper">签发完整新版整卷（撤旧单换新版）</button>
    </form>
    <p v-if="message" class="status-line" role="status">{{ message }}</p>

    <h3>已签发印次与领取记录</h3>
    <div class="table-scroll"><table class="data-table">
      <thead><tr><th>印次编号</th><th>试卷</th><th>方式</th><th>题号→正文</th><th>效力</th><th>领取</th></tr></thead>
      <tbody>
        <tr v-for="proof in issuedProofs" :key="proof.id">
          <td>{{ proof.editionId }}</td><td>{{ proof.paper }}</td><td>{{ proof.mode }}</td>
          <td>第 {{ proof.number }} 题：<span v-html="proofHTML(proof.body)" /></td>
          <td><span :class="['status-pill', validity(proof).usable ? 'pill-confirmed' : 'pill-replaced']">{{ validity(proof).label }}</span></td>
          <td class="row-actions">
            <button type="button" class="link" @click="downloadOne(proof)">下载 HTML</button>
            <button type="button" class="link" @click="claim(proof.id)">凭回单领取（{{ claimCount(proof.id) }} 次）</button>
          </td>
        </tr>
        <tr v-if="!issuedProofs.length"><td colspan="6" class="empty-state">尚未签发任何印次</td></tr>
      </tbody>
    </table></div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { proofHTML } from '@/proof/content'
import { listErrata, type Errata } from '@/proof/errata'
import { listProofs, type Proof } from '@/proof/records'
import { availableCorrectionsForPrint, issuedErrataIdSet, planErrataProofs, planFullPaperProofs } from '@/proof/workflow'
import {
  claimProof,
  claimsOfProof,
  describeProofValidity,
  issueEdition,
  listIssuedProofs,
  proofsOfEdition,
  suggestEditionId,
  type IssuedProof,
} from '@/proof/editions'
import { downloadEditionDocument } from '@/proof/downloads'

const errata = defineModel<Errata[]>('errata', { required: true })
const proofs = defineModel<Proof[]>('proofs', { required: true })
const issuedProofs = defineModel<IssuedProof[]>('issued', { required: true })

const paper = ref('')
const selected = ref<string[]>([])
const message = ref('')
const errataEditionId = ref('')
const fullEditionId = ref('')

const papers = computed(() =>
  Array.from(new Set([...errata.value.map((item) => item.paper), ...proofs.value.map((item) => item.paper)])),
)
const available = computed(() =>
  paper.value
    ? availableCorrectionsForPrint(errata.value, paper.value, issuedErrataIdSet(issuedProofs.value))
    : [],
)
const suggestedErrataId = computed(() => (paper.value ? suggestEditionId(paper.value, '勘误') : ''))
const suggestedFullId = computed(() => (paper.value ? suggestEditionId(paper.value, '整卷') : ''))

function refreshScope(): void {
  selected.value = []
  message.value = '已刷新本卷可领校样范围'
}

function supersedeNote(id: string): string {
  const old = errata.value.find((item) => item.replacedById === id)
  return old ? `取代同题「${old.body}」旧稿（${old.id.slice(0, 8)}）` : '新增更正'
}

function issue(mode: '勘误' | '整卷'): void {
  if (!paper.value) return
  try {
    if (mode === '勘误') {
      if (!selected.value.length) throw new Error('请先勾选本次要签发的更正')
      const result = issueEdition({
        editionId: errataEditionId.value || suggestEditionId(paper.value, '勘误'),
        paper: paper.value,
        mode,
        plans: planErrataProofs(listErrata(), new Set(selected.value)),
      })
      downloadEditionDocument(result.edition.id, paper.value, result.proofs)
    } else {
      const result = issueEdition({
        editionId: fullEditionId.value || suggestEditionId(paper.value, '整卷'),
        paper: paper.value,
        mode,
        plans: planFullPaperProofs(listProofs(), listErrata(), paper.value),
      })
      downloadEditionDocument(result.edition.id, paper.value, result.proofs)
    }
    issuedProofs.value = listIssuedProofs()
    errata.value = listErrata()
    selected.value = []
    errataEditionId.value = ''
    fullEditionId.value = ''
    message.value = mode === '勘误' ? '勘误印次已签发并下载，原待投递单进入置换夹页复核' : '完整新版整卷已签发并下载，原待投递单已撤下转新版'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function downloadOne(proof: IssuedProof): void {
  downloadEditionDocument(proof.editionId, proof.paper, proofsOfEdition(proof.editionId))
}

function claim(id: string): void {
  claimProof(id)
  message.value = '已凭回单领取；重领同一印次题号与正文对应不变'
}

function claimCount(id: string): number {
  return claimsOfProof(id).length
}

function validity(proof: IssuedProof): { label: string; usable: boolean } {
  return describeProofValidity(proof)
}

function formatTime(value: string | null): string {
  return value ? new Date(value).toLocaleString('zh-CN') : '—'
}
</script>
