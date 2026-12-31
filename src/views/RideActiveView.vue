<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as maplibregl from 'maplibre-gl'
import { ArrowLeft, Users, Briefcase, PhoneCall, XCircle, CheckCircle2 } from 'lucide-vue-next'
import {
  createMap,
  getRoute,
  setRouteEndpoints,
  setRouteLayer,
  setUserLocationMarker,
  stopAnimationLoop,
  LOS_TEQUES_CENTER
} from '../services/mapService'
import { MAX_LUGGAGE_PER_RIDE, MAX_PASSENGERS_PER_RIDE } from '../services/pricingService'
import { supabase } from '../lib/supabase'

type RideStatus = 'searching' | 'accepted' | 'in_progress' | 'completed' | 'cancelled'

interface RideDraft {
  originLabel: string
  originCoords: [number, number]
  destinationLabel: string
  destinationCoords: [number, number]
  category: 'go' | 'plus' | 'max'
  maxPassengers?: number
  maxLuggage?: number
  fareUsd: number
  driverPayoutUsd?: number
  distanceKm: number
  durationMin: number
  paymentMethod: string
  scheduledFor?: string
  promoCode?: string | null
  discountUsd?: number
}

const RUMMBO_DRAFT_KEY = 'rumbbo_ride_draft'

const router = useRouter()
const mapContainer = ref<HTMLElement | null>(null)
let map: maplibregl.Map | null = null
let rideChannel: ReturnType<typeof supabase.channel> | null = null
let fallbackTimer: number | null = null

const rideId = ref<string | null>(null)
const status = ref<RideStatus>('searching')
const syncNote = ref('Sincronizando con Rumbbo...')
const draft = ref<RideDraft | null>(null)

const loadDraft = (): RideDraft | null => {
  try {
    const raw = sessionStorage.getItem(RUMMBO_DRAFT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as RideDraft
  } catch {
    return null
  }
}

const passengersCount = computed(() =>
  Math.min(draft.value?.maxPassengers ?? MAX_PASSENGERS_PER_RIDE, MAX_PASSENGERS_PER_RIDE)
)

const luggageCount = computed(() =>
  Math.min(draft.value?.maxLuggage ?? MAX_LUGGAGE_PER_RIDE, MAX_LUGGAGE_PER_RIDE)
)

const statusText = computed(() => {
  switch (status.value) {
    case 'searching':
      return 'Buscando conductor disponible...'
    case 'accepted':
      return 'Conductor asignado · En camino'
    case 'in_progress':
      return 'Viaje en curso'
    case 'completed':
      return 'Viaje completado'
    case 'cancelled':
      return 'Viaje cancelado'
  }
})

const createRideRecord = async (currentDraft: RideDraft) => {
  try {
    const { data, error } = await supabase
      .from('rides')
      .insert({
        origin_label: currentDraft.originLabel,
        destination_label: currentDraft.destinationLabel,
        origin_lng: currentDraft.originCoords[0],
        origin_lat: currentDraft.originCoords[1],
        dest_lng: currentDraft.destinationCoords[0],
        dest_lat: currentDraft.destinationCoords[1],
        category: currentDraft.category,
        max_passengers: passengersCount.value,
        max_luggage: luggageCount.value,
        fare_usd: currentDraft.fareUsd,
        driver_payout_usd: currentDraft.driverPayoutUsd ?? currentDraft.fareUsd,
        distance_km: currentDraft.distanceKm,
        duration_min: currentDraft.durationMin,
        payment_method: currentDraft.paymentMethod,
        promo_code: currentDraft.promoCode ?? null,
        discount_usd: currentDraft.discountUsd ?? 0,
        status: 'searching'
      })
      .select('id, status')
      .single()

    if (error || !data) {
      syncNote.value = 'Modo local activo (sin sesión/tabla rides en Supabase)'
      return
    }

    rideId.value = String(data.id)
    status.value = (data.status as RideStatus) || 'searching'
    syncNote.value = `Solicitud #${rideId.value.slice(0, 8)} en vivo`

    rideChannel = supabase
      .channel(`public:rides:${rideId.value}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rides',
          filter: `id=eq.${rideId.value}`
        },
        (payload) => {
          const nextStatus = (payload.new as { status?: RideStatus })?.status
          if (nextStatus) status.value = nextStatus
        }
      )
      .subscribe()
  } catch {
    syncNote.value = 'Modo local activo'
  }
}

const cancelRide = async () => {
  if (rideId.value) {
    try {
      await supabase.from('rides').update({ status: 'cancelled' }).eq('id', rideId.value)
    } catch {
      // Ignora fallo de red en prueba local
    }
  }
  status.value = 'cancelled'
}

const completeRide = async () => {
  if (rideId.value) {
    try {
      await supabase.from('rides').update({ status: 'completed' }).eq('id', rideId.value)
    } catch {
      // Ignora fallo de red en prueba local
    }
  }
  status.value = 'completed'
}

onMounted(async () => {
  const currentDraft = loadDraft()
  if (!currentDraft) {
    router.replace('/')
    return
  }
  draft.value = currentDraft

  await createRideRecord(currentDraft)

  // Avance visual de respaldo si no hay conductor real respondiendo en pruebas
  fallbackTimer = window.setTimeout(() => {
    if (status.value === 'searching') {
      status.value = 'accepted'
    }
  }, 4500)

  if (!mapContainer.value) return
  map = createMap(mapContainer.value)

  map.on('load', async () => {
    if (!map) return
    const origin = currentDraft.originCoords || LOS_TEQUES_CENTER
    const dest = currentDraft.destinationCoords || origin

    setUserLocationMarker(map, origin, 'Origen')
    setRouteEndpoints(map, origin, dest)

    const route = await getRoute(origin, dest)
    setRouteLayer(map, 'rumbbo-active-route', 'rumbbo-active-line', route.geometry)

    const bounds = new maplibregl.LngLatBounds()
    bounds.extend(origin)
    bounds.extend(dest)
    map.fitBounds(bounds, {
      padding: { top: 90, bottom: 340, left: 40, right: 40 },
      maxZoom: 15,
      duration: 600
    })
  })
})

onUnmounted(() => {
  if (fallbackTimer !== null) clearTimeout(fallbackTimer)
  stopAnimationLoop()
  if (rideChannel) {
    void supabase.removeChannel(rideChannel)
    rideChannel = null
  }
  map?.remove()
  map = null
})
</script>

<template>
  <div class="relative w-full h-screen overflow-hidden bg-rumbbo-surface">
    <div ref="mapContainer" class="w-full h-full"></div>

    <!-- Header -->
    <div class="absolute top-4 left-4 right-4 z-20 flex items-center justify-between">
      <button
        @click="router.push('/')"
        class="w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center text-rumbbo-ink"
        aria-label="Volver"
      >
        <ArrowLeft class="w-5 h-5" />
      </button>

      <div class="bg-white/95 shadow-md rounded-full px-4 py-2 text-xs font-extrabold text-rumbbo-blue">
        {{ statusText }}
      </div>

      <div class="w-11 h-11"></div>
    </div>

    <!-- Panel inferior del viaje -->
    <div
      v-if="draft"
      class="absolute bottom-0 inset-x-0 z-30 bg-white rounded-t-3xl shadow-[0_-10px_35px_rgba(11,40,181,0.14)] p-5 space-y-4 border-t border-rumbbo-border"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs text-rumbbo-muted truncate">{{ draft.originLabel }}</p>
          <p class="text-base font-bold text-rumbbo-ink truncate">{{ draft.destinationLabel }}</p>
          <p class="text-xs text-rumbbo-muted mt-0.5">
            {{ draft.distanceKm }} km · {{ draft.durationMin }} min · {{ draft.paymentMethod }}
          </p>
        </div>

        <div class="text-right shrink-0">
          <p class="font-display text-xl font-extrabold text-rumbbo-blue">
            ${{ draft.fareUsd.toFixed(2) }}
          </p>
          <p v-if="draft.promoCode" class="text-[11px] font-bold text-emerald-700">
            Cupón {{ draft.promoCode }}
          </p>
        </div>
      </div>

      <!-- Capacidad estricta: máx 3 pasajeros y 2 maletas -->
      <div class="flex items-center gap-2 text-xs font-bold text-rumbbo-ink">
        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rumbbo-surface border border-rumbbo-border">
          <Users class="w-3.5 h-3.5 text-rumbbo-blue" />
          Máx. {{ passengersCount }} pasajeros
        </span>
        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rumbbo-surface border border-rumbbo-border">
          <Briefcase class="w-3.5 h-3.5 text-rumbbo-blue" />
          Máx. {{ luggageCount }} maletas
        </span>
      </div>

      <p class="text-[11px] text-rumbbo-muted">{{ syncNote }}</p>

      <div class="flex gap-2.5">
        <button
          v-if="status !== 'completed' && status !== 'cancelled'"
          @click="cancelRide"
          class="flex-1 py-3.5 rounded-2xl border border-rose-200 text-rose-700 font-bold text-sm flex items-center justify-center gap-1.5"
        >
          <XCircle class="w-4 h-4" />
          Cancelar
        </button>

        <button
          v-if="status === 'in_progress' || status === 'accepted'"
          @click="completeRide"
          style="background-color: #0b28b5; color: #ffffff;"
          class="flex-1 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-1.5"
        >
          <CheckCircle2 class="w-4 h-4" />
          Finalizar viaje
        </button>

        <button
          v-if="status === 'completed' || status === 'cancelled'"
          @click="router.push('/')"
          style="background-color: #0b28b5; color: #ffffff;"
          class="flex-1 py-3.5 rounded-2xl font-bold text-sm"
        >
          Pedir otro Rumbbo
        </button>

        <a
          v-if="status === 'accepted' || status === 'in_progress'"
          href="tel:"
          class="w-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center"
          aria-label="Llamar al conductor"
        >
          <PhoneCall class="w-4 h-4" />
        </a>
      </div>
    </div>
  </div>
</template>