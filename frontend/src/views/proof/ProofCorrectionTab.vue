<template>
  <div class="proof-tab">
    <p class="page-desc">校对组按两所虚拟学校批量办理错字更正；每条更正单独确认，红笔备注仅供内部核对，不会进入考生版。</p>

    <form class="filter-bar" @submit.prevent="createNewBatch">
      <label class="filter-item"><span>办理学校</span>
        <select v-model="batchSchool" required>
          <option disabled value="">选择学校</option>
          <option v-for="school in VIRTUAL_SCHOOLS" :key="school">{{ school }}</option>
        </select>
      </label>
      <label class="filter-item"><span>批次名称</span><input v-model.trim="batchName" placeholder="可留空自动命名"></label>
      <button class="btn primary" type="submit">新建更正批次</button>
    </form>

    <form v-if="activeBatch" class="filter-bar" @submit.prevent="addErrata">
      <strong class="batch-tag">当前批次：{{ activeBatch.name }}（{{ activeBatch.school }}）</strong>
      <label class="filter-item"><span>试卷号</span><input v-model.trim="entry.paper" required></label>
      <label class="filter-item"><span>题号</span><input v-model.trim="entry.number" required></label>
      <label class="filter-item"><span>更正正文</span><textarea v-model="entry.body" required /></label>
      <label class="filter-item"><span>红笔校对备注（内部）</span><input v-model="entry.redNote"></label>
      <button class="btn" type="submit">加入本批</button>
    </form>
    <p v-else class="status-line">请先新建一个更正批次，再批量登记错字更正。</p>
    <p v-if="message" class="status-line" role="status">{{ message }}</p>

    <div class="table-scroll"><table class="data-table">
      <thead><tr>
        <th>批次</th><th>学校</th><th>试卷号</th><th>题号</th><th>更正正文预览</th><th>红笔备注</th><th>状态</th><th>办理（按次）</th>
      </tr></thead>
      <tbody>
        <tr v-for="item in errata" :key="item.id" :data-status="item.status">
          <td>{{ batchNameOf(item.batchId) }}</td>
          <td>{{ item.school }}</td>
          <td>{{ item.paper }}</td><td>{{ item.number }}</td>
          <td><div class="proof-preview" v-html="proofHTML(item.body)" /></td>
          <td class="red-note">{{ item.redNote || '—' }}</td>
          <td><span :class="['status-pill', statusClass(item.status)]">{{ item.status }}</span></td>
          <td class="row-actions">
            <button v-if="item.status !== '已确认'" type="button" class="link" @click="confirm(item.id)">确认</button>
            <button v-if="item.status === '待确认'" type="button" class="link" @click="reject(item.id)">退回</button>
            <span v-if="item.status === '已取代'" class="muted-text">已被同号新稿取代</span>
            <span v-if="item.status === '已确认'" class="muted-text">已确认，可供印务</span>
          </td>
        </tr>
        <tr v-if="!errata.length"><td colspan="8" class="empty-state">暂无更正</td></tr>
      </tbody>
    </table></div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { proofHTML } from '@/proof/content'
import {
  VIRTUAL_SCHOOLS,
  confirmErrata,
  createBatch,
  listBatches,
  listErrata,
  registerErrata,
  rejectErrata,
  type CorrectionBatch,
  type Errata,
  type ErrataInput,
} from '@/proof/errata'

const errata = defineModel<Errata[]>('errata', { required: true })
const batches = ref<CorrectionBatch[]>(listBatches())
const activeBatchId = ref(batches.value[0]?.id ?? '')
const batchSchool = ref<string>('')
const batchName = ref('')
const message = ref('')
const entry = reactive<ErrataInput>({ paper: '', number: '', body: '', school: '', redNote: '' })

const activeBatch = computed(() => batches.value.find((batch) => batch.id === activeBatchId.value) ?? null)

function batchNameOf(id: string): string {
  return batches.value.find((batch) => batch.id === id)?.name ?? '—'
}

function createNewBatch(): void {
  try {
    const batch = createBatch(batchName.value, batchSchool.value)
    batches.value = listBatches()
    activeBatchId.value = batch.id
    batchName.value = ''
    message.value = `批次「${batch.name}」已创建`
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function addErrata(): void {
  if (!activeBatch.value) {
    message.value = '请先选择更正批次'
    return
  }
  try {
    registerErrata({ ...entry, school: activeBatch.value.school }, activeBatch.value.id)
    errata.value = listErrata()
    entry.number = ''
    entry.body = ''
    entry.redNote = ''
    message.value = '更正已加入本批，待校对组确认'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function confirm(id: string): void {
  confirmErrata(id)
  errata.value = listErrata()
  message.value = '更正已确认；同号旧稿（若有）已转为已取代'
}

function reject(id: string): void {
  rejectErrata(id)
  errata.value = listErrata()
  message.value = '未确认更正已退回删除'
}

function statusClass(status: Errata['status']): string {
  return { 待确认: 'pill-pending', 已确认: 'pill-confirmed', 已取代: 'pill-replaced' }[status]
}
</script>
