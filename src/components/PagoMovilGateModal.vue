<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { X, Copy, Check, Upload, ShieldCheck, Smartphone } from 'lucide-vue-next'

export interface DriverPagoMovilInfo {
  bank: string
  phone: string
  idNumber: string
  holderName: string
}

export interface PagoMovilConfirmPayload {
  reference: string
  receiptName: string | null
  receiptPreviewUrl: string | null
}

const props = defineProps<{
  open: boolean
  amountUsd: number
  bcvRate: number
  driverInfo: DriverPagoMovilInfo
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'confirm', payload: PagoMovilConfirmPayload): void
}>()

const reference = ref('')
const receiptName = ref<string | null>(null)
const receiptPreviewUrl = ref<string | null>(null)
const copiedKey = ref<'phone' | 'id' | 'amount' | null>(null)
const errorMsg = ref<string | null>(null)

const amountBs = computed(() => (props.amountUsd * props.bcvRate).toFixed(2))
const cleanRef = computed(() => reference.value.replace(/\s+/g, '').trim())
const canConfirm = computed(() => cleanRef.value.length >= 4 && !props.isSubmitting)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      errorMsg.value = null
      copiedKey.value = null
    }
  }
)

const copyText = async (value: string, key: 'phone' | 'id' | 'amount') => {
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 1600)
  } catch {
    errorMsg.value = 'No se pudo copiar automáticamente; copia manual.'
  }
}

const onFileChange = (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  if (receiptPreviewUrl.value) {
    URL.revokeObjectURL(receiptPreviewUrl.value)
  }
  receiptName.value = file.name
  receiptPreviewUrl.value = URL.createObjectURL(file)
  errorMsg.value = null
}

const submitPayment = () => {
  if (cleanRef.value.length < 4) {
    errorMsg.value = 'Ingresa al menos los últimos 4 dígitos o la referencia del Pago Móvil.'
    return
  }
  errorMsg.value = null
  emit('confirm', {
    reference: cleanRef.value,
    receiptName: receiptName.value,
    receiptPreviewUrl: receiptPreviewUrl.value
  })
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end"
    @click.self="emit('close')"
  >
    <div class="w-full bg-white rounded-t-3xl p-4 space-y-3 max-h-[88dvh] overflow-y-auto no-scrollbar">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <div class="w-9 h-9 rounded-2xl bg-blue-50 text-rumbbo-blue flex items-center justify-center">
            <Smartphone class="w-4 h-4" />
          </div>
          <div>
            <p class="text-[10px] font-extrabold uppercase tracking-wider text-rumbbo-blue">
              Pago directo al conductor
            </p>
            <h3 class="font-display text-base font-bold text-rumbbo-ink">
              Confirmar transferencia
            </h3>
          </div>
        </div>
        <button
          type="button"
          @click="emit('close')"
          class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"
          aria-label="Cerrar"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="rounded-2xl bg-rumbbo-surface border border-rumbbo-border px-3.5 py-2.5 flex items-center justify-between">
        <div>
          <p class="text-[11px] text-rumbbo-muted">Total a transferir</p>
          <p class="font-display text-lg font-extrabold text-rumbbo-ink">
            Bs. {{ amountBs }}
            <span class="text-xs font-mono font-semibold text-rumbbo-muted">
              (${{ amountUsd.toFixed(2) }})
            </span>
          </p>
        </div>
        <button
          type="button"
          @click="copyText(amountBs, 'amount')"
          class="px-2.5 py-1.5 rounded-xl bg-white border border-rumbbo-border text-xs font-bold text-rumbbo-blue flex items-center gap-1"
        >
          <Check v-if="copiedKey === 'amount'" class="w-3.5 h-3.5" />
          <Copy v-else class="w-3.5 h-3.5" />
          {{ copiedKey === 'amount' ? 'Copiado' : 'Monto' }}
        </button>
      </div>

      <div class="rounded-2xl border border-rumbbo-border p-3 space-y-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="text-rumbbo-muted">Banco</span>
          <span class="font-bold text-rumbbo-ink">{{ driverInfo.bank }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-rumbbo-muted">Titular</span>
          <span class="font-semibold text-rumbbo-ink">{{ driverInfo.holderName }}</span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-rumbbo-muted">Teléfono</span>
          <button
            type="button"
            @click="copyText(driverInfo.phone, 'phone')"
            class="font-mono font-bold text-rumbbo-blue inline-flex items-center gap-1"
          >
            {{ driverInfo.phone }}
            <Check v-if="copiedKey === 'phone'" class="w-3.5 h-3.5" />
            <Copy v-else class="w-3.5 h-3.5" />
          </button>
        </div>
        <div class="flex items-center justify-between gap-2">
          <span class="text-rumbbo-muted">Cédula / RIF</span>
          <button
            type="button"
            @click="copyText(driverInfo.idNumber, 'id')"
            class="font-mono font-bold text-rumbbo-blue inline-flex items-center gap-1"
          >
            {{ driverInfo.idNumber }}
            <Check v-if="copiedKey === 'id'" class="w-3.5 h-3.5" />
            <Copy v-else class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <label class="block space-y-1">
        <span class="text-xs font-bold text-rumbbo-ink">Número de referencia</span>
        <input
          v-model="reference"
          type="text"
          inputmode="numeric"
          placeholder="Ej. 00481923"
          class="w-full px-3.5 py-2.5 rounded-2xl bg-rumbbo-surface border border-rumbbo-border text-sm font-mono outline-none focus:border-rumbbo-blue"
        />
      </label>

      <div class="space-y-1.5">
        <label class="flex items-center justify-between px-3.5 py-2.5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 cursor-pointer">
          <span class="text-xs font-semibold text-slate-700 flex items-center gap-2 truncate">
            <Upload class="w-4 h-4 text-rumbbo-blue shrink-0" />
            <span class="truncate">{{ receiptName || 'Adjuntar capture (opcional)' }}</span>
          </span>
          <span class="text-[11px] font-bold text-rumbbo-blue shrink-0">Elegir</span>
          <input type="file" accept="image/*" class="hidden" @change="onFileChange" />
        </label>

        <div v-if="receiptPreviewUrl" class="rounded-2xl overflow-hidden border border-rumbbo-border max-h-36">
          <img :src="receiptPreviewUrl" alt="Capture de Pago Móvil" class="w-full h-36 object-cover" />
        </div>
      </div>

      <p class="text-[11px] text-rumbbo-muted flex items-center gap-1.5">
        <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
        Muestra el capture al llegar y registra la referencia para activar el viaje.
      </p>

      <p v-if="errorMsg" class="text-xs font-semibold text-rose-600">
        {{ errorMsg }}
      </p>

      <button
        type="button"
        :disabled="!canConfirm"
        @click="submitPayment"
        style="background-color: #0b28b5; color: #ffffff;"
        class="w-full font-display font-bold py-3.5 rounded-2xl shadow-lg shadow-blue-900/20 disabled:opacity-50 transition"
      >
        {{ isSubmitting ? 'Confirmando...' : 'Registrar referencia y pedir' }}
      </button>
    </div>
  </div>
</template>