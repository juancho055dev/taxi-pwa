<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Smartphone, CheckCircle2, Clock, RefreshCw } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'

interface WithdrawalRow {
  id: string
  amount_usd: number
  bcv_rate: number
  amount_bs: number
  method: string
  status: 'pending' | 'processing' | 'paid' | 'rejected'
  created_at: string
}

const router = useRouter()
const activeTab = ref<'summary' | 'withdrawals'>('summary')

const bcvRate = ref(52.0)
const baseAvailableUsd = ref(142.8)
const tripsCount = ref(38)
const onlineHours = ref(42.5)
const tipsUsd = ref(18.5)
const faresUsd = ref(154.0)
const bonusesUsd = ref(12.0)
const commissionPct = ref(18)

const withdrawals = ref<WithdrawalRow[]>([])
const withdrawAmount = ref<string>('50.00')
const isLoadingWithdrawals = ref(false)
const isSubmittingWithdrawal = ref(false)
const feedbackMsg = ref<{ type: 'ok' | 'err'; text: string } | null>(null)

const reservedUsd = computed(() =>
  withdrawals.value
    .filter((w) => w.status === 'pending' || w.status === 'processing' || w.status === 'paid')
    .reduce((acc, w) => acc + Number(w.amount_usd || 0), 0)
)

const availableUsd = computed(() =>
  Math.max(0, Number((baseAvailableUsd.value - reservedUsd.value).toFixed(2)))
)

const commissionUsd = computed(() =>
  Number(((faresUsd.value * commissionPct.value) / 100).toFixed(2))
)
const netWeeklyUsd = computed(() =>
  Number((faresUsd.value + tipsUsd.value + bonusesUsd.value - commissionUsd.value).toFixed(2))
)
const availableBs = computed(() => (availableUsd.value * bcvRate.value).toFixed(2))

const weeklyBars = [
  { day: 'Lun', pct: 48 },
  { day: 'Mar', pct: 62 },
  { day: 'Mié', pct: 55 },
  { day: 'Jue', pct: 74 },
  { day: 'Vie', pct: 100 },
  { day: 'Sáb', pct: 68 },
  { day: 'Dom', pct: 40 }
]

const statusLabel = (status: WithdrawalRow['status']) => {
  switch (status) {
    case 'paid':
      return 'Pagado'
    case 'processing':
      return 'Procesando'
    case 'rejected':
      return 'Rechazado'
    default:
      return 'Pendiente'
  }
}

const statusClass = (status: WithdrawalRow['status']) => {
  switch (status) {
    case 'paid':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'processing':
      return 'bg-blue-50 text-blue-700 border-blue-200'
    case 'rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200'
  }
}

const loadWithdrawals = async () => {
  isLoadingWithdrawals.value = true
  try {
    const { data: auth } = await supabase.auth.getUser()
    const uid = auth.user?.id
    if (!uid) return

    const { data, error } = await supabase
      .from('driver_withdrawals')
      .select('id, amount_usd, bcv_rate, amount_bs, method, status, created_at')
      .eq('driver_id', uid)
      .order('created_at', { ascending: false })
      .limit(20)

    if (!error && Array.isArray(data)) {
      withdrawals.value = data as WithdrawalRow[]
    }
  } finally {
    isLoadingWithdrawals.value = false
  }
}

const requestWithdrawal = async () => {
  feedbackMsg.value = null
  const amount = Number(withdrawAmount.value)

  if (!Number.isFinite(amount) || amount <= 0) {
    feedbackMsg.value = { type: 'err', text: 'Ingresa un monto válido en USD.' }
    return
  }
  if (amount > availableUsd.value) {
    feedbackMsg.value = {
      type: 'err',
      text: `Saldo insuficiente. Disponible: $${availableUsd.value.toFixed(2)}.`
    }
    return
  }

  isSubmittingWithdrawal.value = true
  const amountBs = Number((amount * bcvRate.value).toFixed(2))

  try {
    const { data: auth } = await supabase.auth.getUser()
    const uid = auth.user?.id

    if (uid) {
      const { data, error } = await supabase
        .from('driver_withdrawals')
        .insert({
          driver_id: uid,
          amount_usd: amount,
          bcv_rate: bcvRate.value,
          amount_bs: amountBs,
          method: 'pago_movil',
          status: 'pending'
        })
        .select('id, amount_usd, bcv_rate, amount_bs, method, status, created_at')
        .single()

      if (error) {
        feedbackMsg.value = { type: 'err', text: 'No se pudo registrar el retiro.' }
        return
      }
      if (data) withdrawals.value.unshift(data as WithdrawalRow)
    } else {
      withdrawals.value.unshift({
        id: `local-${Date.now()}`,
        amount_usd: amount,
        bcv_rate: bcvRate.value,
        amount_bs: amountBs,
        method: 'pago_movil',
        status: 'pending',
        created_at: new Date().toISOString()
      })
    }

    feedbackMsg.value = {
      type: 'ok',
      text: `Retiro de $${amount.toFixed(2)} (Bs. ${amountBs.toFixed(2)}) registrado.`
    }
  } finally {
    isSubmittingWithdrawal.value = false
  }
}

const openWithdrawalsTab = () => {
  activeTab.value = 'withdrawals'
  if (availableUsd.value > 0 && Number(withdrawAmount.value) > availableUsd.value) {
    withdrawAmount.value = availableUsd.value.toFixed(2)
  }
}

onMounted(() => {
  void loadWithdrawals()
})
</script>

<template>
  <div class="min-h-dvh bg-slate-50 pb-8">
    <header class="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
      <button @click="router.back()" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
        <ArrowLeft class="w-4 h-4" />
      </button>
      <h1 class="font-display font-bold text-base text-slate-900">Ganancias y Retiros</h1>
      <span class="ml-auto w-6 h-6 rounded-md bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center">
        R
      </span>
    </header>

    <div class="bg-white border-b border-slate-200 grid grid-cols-2 text-xs font-bold">
      <button
        @click="activeTab = 'summary'"
        class="py-3 border-b-2 transition"
        :class="activeTab === 'summary' ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500'"
      >
        Resumen semanal
      </button>
      <button
        @click="openWithdrawalsTab"
        class="py-3 border-b-2 transition"
        :class="activeTab === 'withdrawals' ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500'"
      >
        Retiros
      </button>
    </div>

    <main class="p-4 space-y-4">
      <section class="rounded-3xl bg-gradient-to-br from-blue-700 to-blue-900 text-white p-5 shadow-lg space-y-3">
        <p class="text-xs text-blue-100 font-semibold">Saldo disponible</p>
        <p class="font-display text-3xl font-extrabold">${{ availableUsd.toFixed(2) }}</p>
        <p class="text-xs text-blue-200 font-mono">
          Bs. {{ availableBs }} · Tasa BCV {{ bcvRate.toFixed(2) }}
        </p>

        <div class="grid grid-cols-3 gap-2 pt-1 text-center bg-white/10 rounded-2xl p-2.5">
          <div>
            <p class="text-[10px] text-blue-100">Viajes</p>
            <p class="text-sm font-bold">{{ tripsCount }}</p>
          </div>
          <div>
            <p class="text-[10px] text-blue-100">En línea</p>
            <p class="text-sm font-bold">{{ onlineHours }} h</p>
          </div>
          <div>
            <p class="text-[10px] text-blue-100">Propinas</p>
            <p class="text-sm font-bold">${{ tipsUsd.toFixed(2) }}</p>
          </div>
        </div>

        <button
          type="button"
          @click="openWithdrawalsTab"
          class="w-full py-3 rounded-2xl bg-white text-blue-800 font-bold text-sm"
        >
          Retirar por Pago Móvil
        </button>
      </section>

      <template v-if="activeTab === 'summary'">
        <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-sm font-bold text-slate-900">Semana actual</h2>
            <span class="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
              +14%
            </span>
          </div>
          <div class="h-32 flex items-end justify-between gap-2 pt-4">
            <div v-for="b in weeklyBars" :key="b.day" class="flex-1 flex flex-col items-center gap-1.5">
              <div class="w-full bg-slate-100 rounded-t-lg h-24 flex items-end overflow-hidden">
                <div
                  class="w-full bg-blue-700 rounded-t-lg transition-all"
                  :style="{ height: `${b.pct}%` }"
                ></div>
              </div>
              <span class="text-[10px] font-semibold text-slate-500">{{ b.day }}</span>
            </div>
          </div>
        </section>

        <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-2.5 text-sm">
          <h2 class="font-display font-bold text-slate-900">Desglose de ganancias</h2>
          <div class="flex justify-between text-slate-600">
            <span>Tarifas de viajes ({{ tripsCount }})</span>
            <span class="font-semibold text-slate-900">${{ faresUsd.toFixed(2) }}</span>
          </div>
          <div class="flex justify-between text-emerald-700">
            <span>Propinas de pasajeros</span>
            <span class="font-semibold">+${{ tipsUsd.toFixed(2) }}</span>
          </div>
          <div class="flex justify-between text-emerald-700">
            <span>Bonos por horas pico</span>
            <span class="font-semibold">+${{ bonusesUsd.toFixed(2) }}</span>
          </div>
          <div class="flex justify-between text-rose-600">
            <span>Comisión Rumbbo ({{ commissionPct }}%)</span>
            <span class="font-semibold">-${{ commissionUsd.toFixed(2) }}</span>
          </div>
          <div class="border-t border-slate-200 pt-2.5 flex justify-between font-display font-extrabold text-slate-900">
            <span>Ganancia neta semanal</span>
            <span>${{ netWeeklyUsd.toFixed(2) }}</span>
          </div>
        </section>
      </template>

      <template v-else>
        <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-sm font-bold text-slate-900">Solicitar retiro</h2>
            <button
              type="button"
              :disabled="isLoadingWithdrawals"
              @click="loadWithdrawals"
              class="inline-flex items-center gap-1 text-xs font-bold text-blue-700"
            >
              <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': isLoadingWithdrawals }" />
              Actualizar
            </button>
          </div>

          <label class="block text-xs font-semibold text-slate-600">
            Monto en USD (máx. ${{ availableUsd.toFixed(2) }})
            <input
              v-model="withdrawAmount"
              type="number"
              step="0.01"
              min="1"
              :max="availableUsd"
              class="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 outline-none focus:border-blue-700"
            />
          </label>

          <p class="text-xs text-slate-500 font-mono">
            Equivalente estimado: Bs. {{ ((Number(withdrawAmount) || 0) * bcvRate).toFixed(2) }}
          </p>

          <p
            v-if="feedbackMsg"
            class="text-xs font-semibold rounded-xl px-3 py-2 border"
            :class="
              feedbackMsg.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            "
          >
            {{ feedbackMsg.text }}
          </p>

          <button
            type="button"
            :disabled="isSubmittingWithdrawal || availableUsd <= 0"
            @click="requestWithdrawal"
            class="w-full py-3 rounded-2xl bg-blue-700 text-white font-bold text-sm disabled:opacity-50"
          >
            {{ isSubmittingWithdrawal ? 'Registrando...' : 'Confirmar retiro por Pago Móvil' }}
          </button>
        </section>

        <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-2.5">
          <h3 class="font-display text-sm font-bold text-slate-900">Historial de retiros</h3>

          <p v-if="withdrawals.length === 0" class="text-xs text-slate-500 py-2">
            Aún no tienes retiros registrados.
          </p>

          <div
            v-for="w in withdrawals"
            :key="w.id"
            class="rounded-2xl border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2"
          >
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 font-mono">
                ${{ Number(w.amount_usd).toFixed(2) }} · Bs. {{ Number(w.amount_bs).toFixed(2) }}
              </p>
              <p class="text-[11px] text-slate-500 flex items-center gap-1">
                <Clock class="w-3 h-3" />
                {{ new Date(w.created_at).toLocaleDateString('es-VE') }} · Tasa {{ Number(w.bcv_rate).toFixed(2) }}
              </p>
            </div>
            <span
              class="text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0"
              :class="statusClass(w.status)"
            >
              {{ statusLabel(w.status) }}
            </span>
          </div>
        </section>
      </template>

      <section class="bg-white rounded-2xl border border-slate-200 px-4 py-3 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <Smartphone class="w-5 h-5 text-blue-700" />
          <div>
            <p class="text-xs font-bold text-slate-900">Pago Móvil · Banesco</p>
            <p class="text-[11px] text-slate-500 font-mono">0412-555-0042 · V-21.683.910</p>
          </div>
        </div>
        <span class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
          <CheckCircle2 class="w-3.5 h-3.5" />
          Activo
        </span>
      </section>
    </main>
  </div>
</template>