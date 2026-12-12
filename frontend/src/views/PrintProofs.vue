<template>
  <section class="page proof-desk">
    <header class="page-head">
      <div>
        <h2>印制校样与勘误办理</h2>
        <p class="page-desc">校样登记准印、校对组错字更正、印务窗口签发领取、出库班投递拦截的全流程工作台。</p>
      </div>
    </header>

    <nav class="proof-tabs" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        type="button"
        class="tab-button"
        :class="{ active: activeTab === tab.key }"
        role="tab"
        :aria-selected="activeTab === tab.key"
        @click="activeTab = tab.key"
      >
        {{ tab.label }}
      </button>
    </nav>

    <ProofRegisterTab v-if="activeTab === 'register'" v-model:proofs="proofs" />
    <ProofCorrectionTab v-else-if="activeTab === 'correction'" v-model:errata="errata" />
    <ProofPrintingTab
      v-else-if="activeTab === 'printing'"
      v-model:errata="errata"
      v-model:proofs="proofs"
      v-model:issued="issued"
    />
    <ProofDeliveryTab v-else v-model:issued="issued" />
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import ProofRegisterTab from '@/views/proof/ProofRegisterTab.vue'
import ProofCorrectionTab from '@/views/proof/ProofCorrectionTab.vue'
import ProofPrintingTab from '@/views/proof/ProofPrintingTab.vue'
import ProofDeliveryTab from '@/views/proof/ProofDeliveryTab.vue'
import { listProofs, type Proof } from '@/proof/records'
import { listErrata, type Errata } from '@/proof/errata'
import { listIssuedProofs, type IssuedProof } from '@/proof/editions'

type TabKey = 'register' | 'correction' | 'printing' | 'delivery'
const tabs: { key: TabKey; label: string }[] = [
  { key: 'register', label: '校样登记准印' },
  { key: 'correction', label: '校对组更正' },
  { key: 'printing', label: '印务窗口' },
  { key: 'delivery', label: '出库投递' },
]
const activeTab = ref<TabKey>('register')
const proofs = ref<Proof[]>(listProofs())
const errata = ref<Errata[]>(listErrata())
const issued = ref<IssuedProof[]>(listIssuedProofs())
</script>
