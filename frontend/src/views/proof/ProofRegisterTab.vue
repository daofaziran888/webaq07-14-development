<template>
  <div class="proof-tab">
    <p class="page-desc">登记校样、按题准印或退回。同卷同题号登记多份时，下载只保留最近一次准印的正文。</p>
    <form class="filter-bar" @submit.prevent="register">
      <label class="filter-item"><span>试卷号</span><input v-model.trim="draft.paper" required></label>
      <label class="filter-item"><span>题号</span><input v-model.trim="draft.number" required></label>
      <label class="filter-item"><span>用途</span>
        <select v-model="draft.audience"><option>考生</option><option>内部</option></select>
      </label>
      <label class="filter-item"><span>校样正文</span><textarea v-model="draft.body" required /></label>
      <label class="filter-item"><span>内部备注</span><input v-model="draft.note"></label>
      <button class="btn primary" type="submit">登记校样</button>
    </form>
    <p v-if="message" class="status-line" role="status">{{ message }}</p>
    <div class="table-scroll"><table class="data-table">
      <thead><tr><th>试卷号</th><th>题号</th><th>用途</th><th>校样预览</th><th>内部备注</th><th>状态</th><th>办理</th></tr></thead>
      <tbody>
        <tr v-for="proof in proofs" :key="proof.id">
          <td>{{ proof.paper }}</td><td>{{ proof.number }}</td><td>{{ proof.audience }}</td>
          <td><div class="proof-preview" v-html="proofHTML(proof.body)" /></td>
          <td>{{ proof.note }}</td><td>{{ proof.status }}</td>
          <td class="row-actions">
            <button type="button" class="link" @click="decide(proof.id, '准印')">准印</button>
            <button type="button" class="link" @click="decide(proof.id, '退回')">退回</button>
          </td>
        </tr>
        <tr v-if="!proofs.length"><td colspan="7" class="empty-state">暂无校样</td></tr>
      </tbody>
    </table></div>

    <form class="filter-bar" @submit.prevent="issue">
      <label class="filter-item"><span>签发试卷号</span>
        <select v-model="issuePaper" required>
          <option disabled value="">选择试卷</option>
          <option v-for="paper in papers" :key="paper">{{ paper }}</option>
        </select>
      </label>
      <button class="btn" type="submit" :disabled="!available.length">下载考生校样</button>
      <p class="status-line" aria-live="polite">{{ available.length }} 题可签发（同号去重后）</p>
    </form>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { proofHTML } from '@/proof/content'
import {
  listProofs,
  markProof,
  registerProof,
  type Proof,
  type ProofInput,
  type ProofStatus,
} from '@/proof/records'
import { downloadPrintDocument, printableProofs } from '@/proof/printing'

const proofs = defineModel<Proof[]>('proofs', { required: true })
const draft = reactive<ProofInput>({ paper: '', number: '', body: '', audience: '考生', note: '' })
const message = ref('')
const issuePaper = ref('')
const papers = computed(() => Array.from(new Set(proofs.value.map((proof) => proof.paper))))
const available = computed(() => (issuePaper.value ? printableProofs(proofs.value, issuePaper.value) : []))

function register(): void {
  try {
    const proof = registerProof(draft)
    proofs.value = listProofs()
    issuePaper.value = proof.paper
    draft.number = ''
    draft.body = ''
    draft.note = ''
    message.value = '校样已登记'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function decide(id: string, status: Exclude<ProofStatus, '待校'>): void {
  markProof(id, status)
  proofs.value = listProofs()
  message.value = `校样已${status}`
}

function issue(): void {
  const latest = listProofs()
  if (!printableProofs(latest, issuePaper.value).length) {
    proofs.value = latest
    message.value = '当前试卷没有可签发考生校样'
    return
  }
  downloadPrintDocument(latest, issuePaper.value)
  message.value = '已下载考生校样（同号仅保留最近准印正文）'
}
</script>
