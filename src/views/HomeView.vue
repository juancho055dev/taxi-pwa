<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Car, Clock, Wallet, ShieldCheck, ChevronRight, Sparkles } from 'lucide-vue-next'
import RumbboBottomNav from '../components/RumbboBottomNav.vue'
import { fetchBcvRateConfig } from '../services/driverPaymentService'
import { readPendingCancelFeeUsd } from '../services/standingService'
import { getMyProfileRole, type UserProfileRole } from '../services/roleService'

const router = useRouter()

const profile = ref<UserProfileRole | null>(null)
const bcvRate = ref(52.0)
const bcvDate = ref(new Date().toISOString().slice(0, 10))
const pendingFee = ref(readPendingCancelFeeUsd())

onMounted(async () => {
  const [p, rateCfg] = await Promise.all([
    getMyProfileRole(),
    fetchBcvRateConfig(52.0)
  ])
  profile.value = p
  bcvRate.value = rateCfg.rate
  bcvDate.value = rateCfg.effectiveDate
  pendingFee.value = readPendingCancelFeeUsd()
})
</script>

<template>
  <div class="min-h-dvh bg-slate-50 pb-24">
    <!-- Encabezado con CTA principal gigante -->
    <header class="bg-gradient-to-br from-blue-700 via-blue-800 to-slate-900 text-white px-5 pt-6 pb-9 rounded-b-[2.25rem] shadow-md">
      <div class="max-w-lg mx-auto space-y-5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <img src="/rumbbo-icon.png" alt="Rumbbo" class="w-8 h-8 rounded-xl object-cover bg-white" />
            <span class="font-display font-extrabold text-lg tracking-tight">Rumbbo</span>
          </div>
          <span class="text-[11px] font-mono bg-white/15 px-3 py-1 rounded-full">
            Bs. {{ bcvRate.toFixed(2) }} · {{ bcvDate }}
          </span>
        </div>

        <div class="space-y-1">
          <p class="text-xs text-blue-200 font-semibold">
            {{ profile?.full_name ? `Hola, ${profile.full_name}` : 'Bienvenido a Rumbbo' }}
          </p>
          <h1 class="font-display text-2xl font-extrabold leading-tight">
            ¿A dónde te movemos hoy?
          </h1>
        </div>

        <!-- CTA principal grande -->
        <button
          type="button"
          @click="router.push('/ride')"
          style="background-color: #ffffff; color: #0b28b5;"
          class="w-full min-h-[84px] rounded-3xl px-5 py-4 flex items-center justify-between gap-3 shadow-2xl shadow-slate-950/35 ring-2 ring-white/80 active:scale-[0.98] transition"
        >
          <span class="flex items-center gap-3.5 min-w-0">
            <span class="w-13 h-13 rounded-2xl bg-blue-700 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-900/25">
              <Car class="w-7 h-7" />
            </span>
            <span class="text-left min-w-0">
              <span class="block font-display font-black text-xl leading-none tracking-tight">
                Pedir un viaje
              </span>
              <span class="block text-xs text-slate-600 font-medium mt-1 truncate">
                Mapa en vivo, tarifa al instante y Pago Móvil
              </span>
            </span>
          </span>
          <span class="flex items-center gap-1 shrink-0">
            <span class="hidden sm:inline-block text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 px-2.5 py-1 rounded-full">
              Ir
            </span>
            <ChevronRight class="w-6 h-6 text-blue-700" />
          </span>
        </button>
      </div>
    </header>

    <main class="max-w-lg mx-auto px-4 pt-5 space-y-4">
      <!-- Aviso de recargo pendiente si aplica -->
      <div
        v-if="pendingFee > 0"
        class="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-center justify-between text-xs text-amber-950"
      >
        <span class="font-semibold">Recargo pendiente por cancelación</span>
        <span class="font-mono font-extrabold">+${{ pendingFee.toFixed(2) }}</span>
      </div>

      <!-- Accesos rápidos -->
      <section class="grid grid-cols-2 gap-3">
        <button
          type="button"
          @click="router.push('/history')"
          class="bg-white rounded-3xl border border-slate-200 p-4 text-left space-y-2 shadow-sm hover:border-blue-200 transition"
        >
          <div class="w-9 h-9 rounded-2xl bg-slate-100 text-slate-800 flex items-center justify-center">
            <Clock class="w-4 h-4" />
          </div>
          <p class="font-display font-bold text-sm text-slate-900">Mis viajes</p>
          <p class="text-[11px] text-slate-500">Historial y recibos</p>
        </button>

        <button
          type="button"
          @click="router.push('/payments')"
          class="bg-white rounded-3xl border border-slate-200 p-4 text-left space-y-2 shadow-sm hover:border-blue-200 transition"
        >
          <div class="w-9 h-9 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Wallet class="w-4 h-4" />
          </div>
          <p class="font-display font-bold text-sm text-slate-900">Billetera</p>
          <p class="text-[11px] text-slate-500">Pago Móvil y referencias</p>
        </button>
      </section>

      <!-- Tarjeta de conductor / verificación -->
      <section class="bg-white rounded-3xl border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-sm">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Sparkles class="w-5 h-5" />
          </div>
          <div class="min-w-0">
            <p class="font-display font-bold text-sm text-slate-900 truncate">
              {{
                profile?.role === 'driver' && profile.driver_status === 'approved'
                  ? 'Panel de conductor'
                  : profile?.role === 'driver_pending'
                    ? 'Solicitud en verificación'
                    : 'Conduce con Rumbbo'
              }}
            </p>
            <p class="text-[11px] text-slate-500 truncate">
              {{
                profile?.role === 'driver' && profile.driver_status === 'approved'
                  ? 'Entrar a carreras y ganancias'
                  : 'Postula tu vehículo para revisión'
              }}
            </p>
          </div>
        </div>
        <button
          type="button"
          @click="
            router.push(
              profile?.role === 'driver' && profile.driver_status === 'approved'
                ? '/driver'
                : profile?.role === 'driver_pending'
                  ? '/driver/pending'
                  : '/driver/onboarding'
            )
          "
          class="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0"
        >
          Abrir
        </button>
      </section>

      <section class="bg-white rounded-3xl border border-slate-200 p-4 flex items-center gap-3 text-xs text-slate-600">
        <ShieldCheck class="w-5 h-5 text-emerald-600 shrink-0" />
        <p>Coordinación directa con el conductor: registra tu referencia de Pago Móvil antes de confirmar el traslado.</p>
      </section>
    </main>

    <RumbboBottomNav />
  </div>
</template>