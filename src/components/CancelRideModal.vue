<script setup lang="ts">
import { computed, ref } from 'vue'
import { AlertTriangle, ShieldCheck, X } from 'lucide-vue-next'
import {
  evaluateCancellationPolicy,
  type CancelReasonCode,
  type StandingRole
} from '../services/standingService'

const props = defineProps<{
  open: boolean
  role: StandingRole
  elapsedMinutes: number
  driverDistanceKm: number
  baseFareUsd: number
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm', payload: { reason: CancelReasonCode; feeUsd: number; pointsDelta: number; isFault: boolean }): void
}>()

const selectedReason = ref<CancelReasonCode>(
  props.role === 'driver' ? 'driver_fault' : 'passenger_late'
)

const reasons = computed(() =>
  props.role === 'passenger'
    ? [
        { code: 'passenger_late' as CancelReasonCode, label: 'Cambié de planes / me equivoqué' },
        { code: 'no_fault_delay' as CancelReasonCode, label: 'El chofer tarda demasiado' },
        { code: 'safety_issue' as CancelReasonCode, label: 'Incidencia de seguridad' }
      ]
    : [
        { code: 'driver_fault' as CancelReasonCode, label: 'No puedo completar el traslado' },
        { code: 'passenger_no_show' as CancelReasonCode, label: 'Pasajero no apareció en el punto' },
        { code: 'safety_issue' as CancelReasonCode, label: 'Zona insegura / bloqueo' }
      ]
)

const policy = computed(() =>
  evaluateCancellationPolicy({
    role: props.role,
    reason: selectedReason.value,
    elapsedMinutes: props.elapsedMinutes,
    driverDistanceKm: props.driverDistanceKm,
    baseFareUsd: props.baseFareUsd
  })
)
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end"
    @click.self="emit('close')"
  >
    <div class="w-full bg-white rounded-t-3xl p-4 space-y-3">
      <div class="flex items-center justify-between">
        <div>
          <h3 class="font-display text-base font-bold text-slate-900">Cancelar viaje</h3>
          <p class="text-xs text-slate-500">Revisa el impacto antes de confirmar</p>
        </div>
        <button
          type="button"
          @click="emit('close')"
          class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-1.5">
        <button
          v-for="r in reasons"
          :key="r.code"
          type="button"
          @click="selectedReason = r.code"
          class="w-full text-left px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition"
          :class="
            selectedReason === r.code
              ? 'border-blue-700 bg-blue-50 text-blue-950'
              : 'border-slate-200 bg-white text-slate-700'
          "
        >
          {{ r.label }}
        </button>
      </div>

      <div
        class="p-3 rounded-2xl border flex items-start gap-2.5"
        :class="
          policy.severity === 'ok'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : policy.severity === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
        "
      >
        <ShieldCheck v-if="policy.severity === 'ok'" class="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
        <AlertTriangle v-else class="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
        <div class="text-xs space-y-0.5">
          <p class="font-bold">{{ policy.title }}</p>
          <p>{{ policy.description }}</p>
          <p class="font-mono font-bold pt-0.5">
            Cargo: ${{ policy.feeUsd.toFixed(2) }} · Puntos: {{ policy.pointsDelta }}
          </p>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          @click="emit('close')"
          class="py-3 rounded-xl border border-slate-300 text-slate-700 font-bold text-sm"
        >
          Mantener viaje
        </button>
        <button
          type="button"
          @click="
            emit('confirm', {
              reason: policy.reason,
              feeUsd: policy.feeUsd,
              pointsDelta: policy.pointsDelta,
              isFault: policy.isFault
            })
          "
          class="py-3 rounded-xl bg-rose-600 text-white font-bold text-sm"
        >
          Confirmar cancelación
        </button>
      </div>
    </div>
  </div>
</template>