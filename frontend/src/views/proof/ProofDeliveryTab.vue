<template>
  <div class="proof-tab">
    <p class="page-desc">出库班从原回单的待投递记录实际办理。被乙稿取代的甲稿投递单会被拦截：换夹页复核或转新版后才能放行。</p>
    <p v-if="message" class="status-line" role="status">{{ message }}</p>
    <div class="table-scroll"><table class="data-table">
      <thead><tr>
        <th>回单/印次</th><th>试卷</th><th>题号</th><th>方式</th><th>投递单状态</th><th>关联正文</th><th>办理</th>
      </tr></thead>
      <tbody>
        <tr v-for="order in orders" :key="order.id" :data-status="order.status">
          <td>{{ order.editionId }}</td><td>{{ order.paper }}</td><td>第 {{ order.number }} 题</td>
          <td>{{ order.mode }}</td>
          <td><span :class="['status-pill', deliveryClass(order.status)]">{{ order.status }}</span></td>
          <td>
            <span v-if="proofOf(order.issuedProofId)" v-html="proofHTML(proofOf(order.issuedProofId)!.body)"></span>
            <span v-else class="muted-text">校样快照缺失</span>
          </td>
          <td class="row-actions">
            <button type="button" class="link" @click="tryDeliver(order.id)">凭单办理出库</button>
            <button v-if="order.status === '待置换夹页复核'" type="button" class="link" @click="swap(order.id)">换好乙夹页并复核</button>
          </td>
        </tr>
        <tr v-if="!orders.length"><td colspan="7" class="empty-state">暂无投递记录</td></tr>
      </tbody>
    </table></div>

    <h3>旧印次勘误效力核对（同一回单）</h3>
    <div class="table-scroll"><table class="data-table">
      <thead><tr><th>旧印次</th><th>题号</th><th>勘误正文</th><th>现在能否作为投递依据</th></tr></thead>
      <tbody>
        <tr v-for="proof in errataProofs" :key="proof.id">
          <td>{{ proof.editionId }}</td><td>第 {{ proof.number }} 题</td>
          <td v-html="proofHTML(proof.body)"></td>
          <td><span :class="['status-pill', validity(proof).usable ? 'pill-confirmed' : 'pill-replaced']">{{ validity(proof).label }}</span></td>
        </tr>
        <tr v-if="!errataProofs.length"><td colspan="4" class="empty-state">暂无勘误印次</td></tr>
      </tbody>
    </table></div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { proofHTML } from '@/proof/content'
import {
  attemptDelivery,
  completeInsertSwap,
  describeProofValidity,
  listDeliveryOrders,
  listIssuedProofs,
  type DeliveryOrder,
  type IssuedProof,
} from '@/proof/editions'
import type { DeliveryStatus } from '@/proof/workflow'

const proofs = defineModel<IssuedProof[]>('issued', { required: true })
const orders = ref<DeliveryOrder[]>(listDeliveryOrders())
const message = ref('')

const errataProofs = computed(() => proofs.value.filter((proof) => proof.mode === '勘误'))

function reload(): void {
  orders.value = listDeliveryOrders()
  proofs.value = listIssuedProofs()
}

function tryDeliver(id: string): void {
  try {
    const order = attemptDelivery(id)
    message.value = `已放行：${order.editionId} 第 ${order.number} 题`
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
  reload()
}

function swap(id: string): void {
  try {
    completeInsertSwap(id)
    message.value = '乙稿夹页已换好并复核通过，可继续投递原卷'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
  reload()
}

function deliveryClass(status: DeliveryStatus): string {
  return {
    待投递: 'pill-confirmed',
    已放行: 'pill-confirmed',
    待置换夹页复核: 'pill-pending',
    已撤下转新版: 'pill-replaced',
  }[status]
}

function validity(proof: IssuedProof): { label: string; usable: boolean } {
  return describeProofValidity(proof)
}

function proofOf(issuedProofId: string): IssuedProof | undefined {
  return proofs.value.find((proof) => proof.id === issuedProofId)
}
</script>
