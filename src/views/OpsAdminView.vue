<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, CheckCircle2, XCircle, ShieldBan, RefreshCw, DollarSign } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { fetchBcvRateConfig, saveManualBcvLocal } from '../services/driverPaymentService'
import { invalidateProfileRoleCache } from '../router'

interface DriverAppRow {
  user_id: string
  full_name: string
  id_number: string
  phone: string
  license_number: string
  vehicle_brand: string
  vehicle_model: string | null
  vehicle_year: number
  plate: string
  category: string
  pm_bank: string
  pm_phone: string
  status: 'pending_review' | 'approved' | 'rejected' | 'suspended'
  updated_at: string
}

type DriverDecision = 'approved' | 'rejected' | 'suspended'

const router = useRouter()
const isLoading = ref(false)
const feedback = ref<string | null>(null)
const errorMsg = ref<string | null>(null)

// Tasa BCV
const bcvRate = ref('52.00')
const bcvDate = ref(new Date().toISOString().slice(0, 10))
const savingRate = ref(false)

// Postulaciones
const applications = ref<DriverAppRow[]>([])

const loadAll = async () => {
  isLoading.value = true
  errorMsg.value = null
  try {
    const [rateCfg, appsRes] = await Promise.all([
      fetchBcvRateConfig(52.0),
      supabase
        .from('driver_applications')
        .select('*')
        .order('updated_at', { ascending: false })
    ])

    bcvRate.value = rateCfg.rate.toFixed(2)
    bcvDate.value = rateCfg.effectiveDate

    if (appsRes.error) {
      console.error('[OpsAdmin loadAll]', appsRes.error)
      errorMsg.value = 'No se pudieron cargar las postulaciones.'
      return
    }
    applications.value = (appsRes.data ?? []) as DriverAppRow[]
  } catch (err) {
    console.error('[OpsAdmin loadAll]', err)
    errorMsg.value = 'No se pudieron cargar los datos operativos.'
  } finally {
    isLoading.value = false
  }
}

const saveBcvRate = async () => {
  feedback.value = null
  errorMsg.value = null
  const num = Number(bcvRate.value)
  if (!num || num <= 0) {
    errorMsg.value = 'Ingresa una tasa BCV válida.'
    return
  }

  savingRate.value = true
  try {
    const now = new Date().toISOString()
    const { error } = await supabase.from('app_rates').upsert(
      {
        id: 'default',
        bcv_rate: num,
        effective_date: bcvDate.value,
        updated_at: now
      },
      { onConflict: 'id' }
    )

    if (error) {
      console.error('[OpsAdmin saveBcvRate]', error)
      errorMsg.value = 'No se pudo guardar la tasa en este momento.'
      return
    }

    saveManualBcvLocal(num, bcvDate.value)
    feedback.value = `Tasa BCV actualizada a Bs. ${num.toFixed(2)} (${bcvDate.value}).`
  } catch (err) {
    console.error('[OpsAdmin saveBcvRate]', err)
    errorMsg.value = 'No se pudo guardar la tasa BCV.'
  } finally {
    savingRate.value = false
  }
}

const setDriverStatus = async (userId: string, status: DriverDecision) => {
  feedback.value = null
  errorMsg.value = null

  try {
    const { error: rpcError } = await supabase.rpc('review_driver_profile', {
      target_user_id: userId,
      decision: status
    })

    if (rpcError) {
      console.error('[OpsAdmin review_driver_profile]', rpcError)
      errorMsg.value = 'No se pudo actualizar el estado del conductor.'
      return
    }

    invalidateProfileRoleCache()
    feedback.value = `Estado del conductor actualizado a: ${status}.`
    await loadAll()
  } catch (err) {
    console.error('[OpsAdmin setDriverStatus]', err)
    errorMsg.value = 'No se pudo procesar la decisión.'
  }
}

onMounted(loadAll)
</script>

<template>
  <div class="min-h-dvh bg-slate-50 pb-10">
    <header class="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <button type="button" @click="router.push('/')" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
          <ArrowLeft class="w-4 h-4" />
        </button>
        <div>
          <h1 class="font-display font-bold text-base text-slate-900">Panel Admin Rumbbo</h1>
          <p class="text-[11px] text-slate-500">Conductores y tasa BCV</p>
        </div>
      </div>
      <button type="button" @click="loadAll" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
        <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': isLoading }" />
      </button>
    </header>

    <main class="max-w-lg mx-auto p-4 space-y-4">
      <p v-if="feedback" class="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
        {{ feedback }}
      </p>
      <p v-if="errorMsg" class="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700" role="alert">
        {{ errorMsg }}
      </p>

      <!-- Tasa BCV -->
      <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <h2 class="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
          <DollarSign class="w-4 h-4 text-blue-700" />
          Tasa BCV manual
        </h2>
        <div class="grid grid-cols-2 gap-2">
          <label class="space-y-1">
            <span class="text-[11px] font-bold text-slate-600">Bs. por USD</span>
            <input v-model="bcvRate" type="number" step="0.01" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
          </label>
          <label class="space-y-1">
            <span class="text-[11px] font-bold text-slate-600">Fecha</span>
            <input v-model="bcvDate" type="date" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
          </label>
        </div>
        <button
          type="button"
          :disabled="savingRate"
          @click="saveBcvRate"
          class="w-full py-2.5 rounded-2xl bg-blue-700 text-white text-xs font-bold disabled:opacity-60"
        >
          {{ savingRate ? 'Guardando...' : 'Guardar tasa BCV' }}
        </button>
      </section>

      <!-- Postulaciones -->
      <section class="space-y-3">
        <h2 class="font-display text-sm font-bold text-slate-900 px-1">
          Solicitudes de conductores ({{ applications.length }})
        </h2>

        <div v-if="applications.length === 0" class="bg-white rounded-3xl border border-slate-200 p-5 text-center text-xs text-slate-500">
          No hay solicitudes registradas todavía.
        </div>

        <article
          v-for="app in applications"
          :key="app.user_id"
          class="bg-white rounded-3xl border border-slate-200 p-4 space-y-2.5 shadow-sm"
        >
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="font-display font-bold text-sm text-slate-900">{{ app.full_name }}</p>
              <p class="text-[11px] text-slate-500 font-mono">
                {{ app.id_number }} · {{ app.phone }}
              </p>
            </div>
            <span
              class="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full"
              :class="{
                'bg-amber-100 text-amber-800': app.status === 'pending_review',
                'bg-emerald-100 text-emerald-800': app.status === 'approved',
                'bg-rose-100 text-rose-800': app.status === 'rejected' || app.status === 'suspended'
              }"
            >
              {{ app.status }}
            </span>
          </div>

          <div class="text-xs text-slate-600 space-y-0.5 bg-slate-50 rounded-2xl p-3">
            <p><strong>Vehículo:</strong> {{ app.vehicle_brand }} {{ app.vehicle_model }} ({{ app.vehicle_year }}) · Placa <span class="font-mono">{{ app.plate }}</span></p>
            <p><strong>Licencia:</strong> <span class="font-mono">{{ app.license_number }}</span> · Categoría {{ app.category.toUpperCase() }}</p>
            <p><strong>Pago Móvil:</strong> {{ app.pm_bank }} · <span class="font-mono">{{ app.pm_phone }}</span></p>
          </div>

          <div class="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              @click="setDriverStatus(app.user_id, 'approved')"
              class="py-2 rounded-xl bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              Aprobar
            </button>
            <button
              type="button"
              @click="setDriverStatus(app.user_id, 'suspended')"
              class="py-2 rounded-xl bg-amber-600 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1"
            >
              <ShieldBan class="w-3.5 h-3.5" />
              Suspender
            </button>
            <button
              type="button"
              @click="setDriverStatus(app.user_id, 'rejected')"
              class="py-2 rounded-xl bg-rose-600 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1"
            >
              <XCircle class="w-3.5 h-3.5" />
              Rechazar
            </button>
          </div>
        </article>
      </section>
    </main>
  </div>
</template>