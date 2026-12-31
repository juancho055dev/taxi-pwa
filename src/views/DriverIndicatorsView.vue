<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowLeft,
  AlertTriangle,
  Award,
  ChevronRight,
  CreditCard,
  Star,
  CheckCircle2,
  Gauge,
  RefreshCw
} from 'lucide-vue-next'
import { TIER_BENEFITS, type StandingTier } from '../services/standingService'
import { supabase } from '../lib/supabase'

const router = useRouter()
const activeTab = ref<'health' | 'ambassador'>('health')
const isLoading = ref(false)
const loadError = ref<string | null>(null)

const metrics = ref({
  tier: 'peligro' as StandingTier,
  points: 42,
  strikes: 0,
  posRate: 0,
  posMin: 0,
  excellentRate: 100,
  excellentMin: 97,
  completionRate: 74,
  completionMin: 75,
  acceptanceRate: 55,
  acceptanceMin: 30
})

const tierMeta = computed(() => TIER_BENEFITS[metrics.value.tier])

const statusTheme = computed(() => {
  switch (metrics.value.tier) {
    case 'peligro':
      return {
        iconBox: 'bg-amber-100 text-amber-600',
        title: 'text-amber-600',
        copy: 'Puedes seguir manejando con normalidad, pero no podrás acceder a los beneficios de nivel.'
      }
    case 'embajador':
      return {
        iconBox: 'bg-indigo-100 text-indigo-700',
        title: 'text-indigo-700',
        copy: 'Tienes el nivel máximo de Rumbbo: comisión reducida y prioridad activa.'
      }
    case 'oro':
      return {
        iconBox: 'bg-yellow-100 text-yellow-700',
        title: 'text-yellow-700',
        copy: 'Nivel activo con prioridad en zonas de alta demanda y descuento en comisión.'
      }
    case 'plata':
      return {
        iconBox: 'bg-sky-100 text-sky-700',
        title: 'text-sky-700',
        copy: 'Buen ritmo: ya cuentas con descuento base en la comisión de tus viajes.'
      }
    default:
      return {
        iconBox: 'bg-slate-100 text-slate-700',
        title: 'text-slate-800',
        copy: 'Cuenta operativa en Bronce. Sube tus puntos y completación para escalar.'
      }
  }
})

const indicators = computed(() => [
  {
    id: 'pos',
    title: 'Tasa POS',
    value: `${metrics.value.posRate}%`,
    min: `min ${metrics.value.posMin}%`,
    ok: metrics.value.posRate >= metrics.value.posMin,
    icon: CreditCard
  },
  {
    id: 'excellent',
    title: 'Tasa de viajes excelentes',
    value: `${metrics.value.excellentRate}%`,
    min: `min ${metrics.value.excellentMin}%`,
    ok: metrics.value.excellentRate >= metrics.value.excellentMin,
    icon: Star
  },
  {
    id: 'completion',
    title: 'Tasa de completación',
    value: `${metrics.value.completionRate}%`,
    min: `min ${metrics.value.completionMin}%`,
    ok: metrics.value.completionRate >= metrics.value.completionMin,
    icon: CheckCircle2
  },
  {
    id: 'acceptance',
    title: 'Tasa de aceptación',
    value: `${metrics.value.acceptanceRate}%`,
    min: `min ${metrics.value.acceptanceMin}%`,
    ok: metrics.value.acceptanceRate >= metrics.value.acceptanceMin,
    icon: Gauge
  }
])

const tierLevels: Array<{
  tier: StandingTier
  name: string
  rule: string
  perk: string
}> = [
  { tier: 'bronce', name: 'Bronce', rule: 'Base operativa (50–119 pts)', perk: 'Comisión estándar.' },
  { tier: 'plata', name: 'Plata', rule: 'Desde 120 pts', perk: '-2% comisión en viajes completados.' },
  { tier: 'oro', name: 'Oro', rule: 'Desde 180 pts', perk: '-4% comisión + prioridad en zonas con demanda.' },
  { tier: 'embajador', name: 'Embajador de Marca', rule: 'Desde 250 pts', perk: '-6% comisión + bonos destacados.' }
]

const loadStanding = async () => {
  isLoading.value = true
  loadError.value = null
  try {
    const { data: auth } = await supabase.auth.getUser()
    const uid = auth.user?.id
    if (!uid) return

    const { data, error } = await supabase
      .from('user_standing')
      .select('*')
      .eq('user_id', uid)
      .maybeSingle()

    if (error) {
      loadError.value = 'No se pudieron sincronizar los indicadores.'
      return
    }

    if (data) {
      metrics.value.tier = (data.tier as StandingTier) ?? 'bronce'
      metrics.value.points = Number(data.points ?? 100)
      metrics.value.strikes = Number(data.cancellation_strikes ?? 0)
      metrics.value.posRate = Number(data.pos_rate ?? 0)
      metrics.value.excellentRate = Number(data.excellent_rate ?? 100)
      metrics.value.completionRate = Number(data.completion_rate ?? 100)
      metrics.value.acceptanceRate = Number(data.acceptance_rate ?? 100)
    }
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  void loadStanding()
})
</script>

<template>
  <div class="min-h-dvh bg-slate-50 pb-8">
    <header class="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
      <button @click="router.back()" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
        <ArrowLeft class="w-4 h-4" />
      </button>
      <h1 class="font-display font-bold text-base text-slate-900">Indicadores</h1>
      <span class="ml-auto text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
        {{ metrics.points }} pts
      </span>
      <button
        type="button"
        :disabled="isLoading"
        @click="loadStanding"
        class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 disabled:opacity-50"
        aria-label="Actualizar indicadores"
      >
        <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': isLoading }" />
      </button>
    </header>

    <div class="bg-white border-b border-slate-200 grid grid-cols-2 text-xs font-bold">
      <button
        @click="activeTab = 'health'"
        class="py-3 border-b-2 transition"
        :class="activeTab === 'health' ? 'border-indigo-700 text-indigo-700' : 'border-transparent text-slate-500'"
      >
        Salud de la cuenta
      </button>
      <button
        @click="activeTab = 'ambassador'"
        class="py-3 border-b-2 transition"
        :class="activeTab === 'ambassador' ? 'border-indigo-700 text-indigo-700' : 'border-transparent text-slate-500'"
      >
        Embajador de Marca
      </button>
    </div>

    <main class="p-4 space-y-4">
      <p v-if="loadError" class="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl px-3.5 py-2.5">
        {{ loadError }}
      </p>

      <template v-if="activeTab === 'health'">
        <section class="bg-white rounded-3xl border border-slate-200 p-5 text-center space-y-2 shadow-sm">
          <div
            class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            :class="statusTheme.iconBox"
          >
            <Award v-if="metrics.tier === 'embajador' || metrics.tier === 'oro'" class="w-6 h-6" />
            <AlertTriangle v-else class="w-6 h-6" />
          </div>
          <h2 class="font-display text-xl font-extrabold" :class="statusTheme.title">
            {{ tierMeta.label }}
          </h2>
          <p class="text-xs text-slate-600 max-w-[280px] mx-auto">
            {{ statusTheme.copy }}
          </p>
          <p v-if="metrics.strikes > 0" class="text-[11px] font-mono text-slate-500">
            Cancelaciones imputables: {{ metrics.strikes }}
          </p>
        </section>

        <section class="space-y-2.5">
          <div
            v-for="item in indicators"
            :key="item.id"
            class="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 flex items-center justify-between gap-3"
          >
            <div class="flex items-center gap-3 min-w-0">
              <component :is="item.icon" class="w-5 h-5 text-indigo-700 shrink-0" />
              <span class="text-sm font-semibold text-slate-800 truncate">{{ item.title }}</span>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span
                class="text-sm font-extrabold"
                :class="item.ok ? 'text-slate-900' : 'text-amber-600'"
              >
                {{ item.value }}
              </span>
              <span class="text-[11px] text-slate-400">({{ item.min }})</span>
              <ChevronRight class="w-4 h-4 text-slate-400" />
            </div>
          </div>
        </section>

        <p class="text-[11px] text-center text-slate-400 pt-1">
          Valores calculados en base a las últimas 300 solicitudes de viaje.
        </p>
      </template>

      <template v-else>
        <section class="bg-white rounded-3xl border border-slate-200 p-5 space-y-3 shadow-sm">
          <div class="flex items-center gap-2.5">
            <Award class="w-6 h-6 text-indigo-700" />
            <div>
              <h2 class="font-display font-bold text-base text-slate-900">Beneficios por nivel Rumbbo</h2>
              <p class="text-xs text-slate-500">
                Descuento actual: -{{ tierMeta.commissionDiscountPct }}%
                <span v-if="tierMeta.priorityBoost">· Prioridad activa</span>
              </p>
            </div>
          </div>

          <div class="space-y-2">
            <div
              v-for="lvl in tierLevels"
              :key="lvl.tier"
              class="rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2"
              :class="
                metrics.tier === lvl.tier
                  ? 'border-indigo-600 bg-indigo-50/70'
                  : 'border-slate-200 bg-white'
              "
            >
              <div>
                <p class="text-xs font-extrabold text-slate-900">{{ lvl.name }}</p>
                <p class="text-[11px] text-slate-500">{{ lvl.rule }}</p>
                <p class="text-xs text-slate-700 mt-0.5">{{ lvl.perk }}</p>
              </div>
              <span
                v-if="metrics.tier === lvl.tier"
                class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-700 text-white shrink-0"
              >
                Actual
              </span>
            </div>
          </div>
        </section>
      </template>
    </main>
  </div>
</template>