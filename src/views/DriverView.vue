<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as maplibregl from 'maplibre-gl'
import {
  CheckCircle2,
  Navigation,
  Zap,
  Star,
  BellRing,
  Clock
} from 'lucide-vue-next'
import {
  createMap,
  initDriversLayer,
  updateDriverTarget,
  stopAnimationLoop,
  LOS_TEQUES_CENTER
} from '../services/mapService'
import { useRealtimeGps } from '../composables/useRealtimeGps'
import { supabase } from '../lib/supabase'

interface RideOffer {
  id: string
  category: string
  price_usd: number
  payment_method: string
  passenger_name: string
  passenger_rating: number
  passenger_trips: number
  pickup_eta: string
  pickup_dist: string
  pickup_address: string
  dropoff_eta: string
  dropoff_dist: string
  dropoff_address: string
}

interface RideRow {
  id: string
  category?: string
  price_usd?: number | string
  payment_method?: string
  pickup_address?: string
  dropoff_address?: string
  driver_eta_minutes?: number
}

const DRIVER_ID = 'driver-demo-1'
const ETA_PRESETS = [3, 5, 8, 12, 15]

const router = useRouter()
const mapContainer = ref<HTMLElement | null>(null)
let map: maplibregl.Map | null = null
let offerTimer: number | null = null
let toastTimer: number | null = null
let rideChannel: ReturnType<typeof supabase.channel> | null = null

const isOnline = ref(true)
const isAccepting = ref(false)
const todayEarnings = ref(48.5)
const countdown = ref(15)
const statusToast = ref<string | null>(null)
const currentOffer = ref<RideOffer | null>(null)

// Estado del viaje aceptado: solo el conductor puede modificar este ETA
const activeRideId = ref<string | null>(null)
const driverEtaMinutes = ref<number>(5)

const gps = useRealtimeGps({
  role: 'driver',
  driverId: DRIVER_ID,
  pushIntervalMs: 2500,
  onPoint: (pt) => {
    if (!map || !map.isStyleLoaded()) return
    updateDriverTarget(map, {
      driver_id: 'me-driver',
      lng: pt.lng,
      lat: pt.lat,
      heading: pt.heading
    })
  }
})

const clearOfferTimer = () => {
  if (offerTimer !== null) {
    clearInterval(offerTimer)
    offerTimer = null
  }
}

const showToast = (msg: string) => {
  statusToast.value = msg
  if (toastTimer !== null) clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    statusToast.value = null
    toastTimer = null
  }, 3000)
}

const rejectOffer = () => {
  clearOfferTimer()
  currentOffer.value = null
  isAccepting.value = false
}

const showOffer = (ride: RideOffer) => {
  if (!isOnline.value) return
  clearOfferTimer()
  isAccepting.value = false
  currentOffer.value = ride
  countdown.value = 15

  if ('vibrate' in navigator) {
    navigator.vibrate([250, 100, 250])
  }

  offerTimer = window.setInterval(() => {
    countdown.value -= 1
    if (countdown.value <= 0) {
      rejectOffer()
    }
  }, 1000)
}

const triggerTestOffer = () => {
  if (!isOnline.value) {
    isOnline.value = true
    void gps.start()
  }
  showOffer({
    id: crypto.randomUUID(),
    category: 'Rumbbo Go',
    price_usd: 5.2,
    payment_method: 'Pago Móvil',
    passenger_name: 'Valeria M.',
    passenger_rating: 4.92,
    passenger_trips: 34,
    pickup_eta: '3 min',
    pickup_dist: '0.8 km',
    pickup_address: 'Av. Bermúdez, Torre Los Teques',
    dropoff_eta: '11 min',
    dropoff_dist: '4.1 km',
    dropoff_address: 'C.C. La Cascada, Los Teques'
  })
}

const toggleOnline = async () => {
  isOnline.value = !isOnline.value
  if (!isOnline.value) {
    rejectOffer()
    await gps.stop(true)
  } else {
    await gps.start()
  }
}

const setManualEta = async (minutes: number) => {
  const clamped = Math.max(1, Math.min(60, minutes))
  driverEtaMinutes.value = clamped

  if (!activeRideId.value) return
  const { error } = await supabase
    .from('rides')
    .update({
      driver_eta_minutes: clamped,
      eta_updated_at: new Date().toISOString()
    })
    .eq('id', activeRideId.value)

  if (error) {
    console.warn('No se pudo sincronizar ETA:', error.message)
  }
}

const acceptOffer = async () => {
  if (!currentOffer.value || isAccepting.value) return
  isAccepting.value = true
  clearOfferTimer()

  const accepted = currentOffer.value
  currentOffer.value = null
  activeRideId.value = accepted.id
  driverEtaMinutes.value = 5

  todayEarnings.value = Number((todayEarnings.value + accepted.price_usd).toFixed(2))
  showToast(`Viaje aceptado · Ajusta tu ETA de llegada (${driverEtaMinutes.value} min)`)

  // Conexión atómica en Supabase:
  // const { error } = await supabase.rpc('accept_ride_atomic', {
  //   p_ride_id: accepted.id,
  //   p_driver_id: DRIVER_ID
  // })
  isAccepting.value = false
}

const centerMap = () => {
  map?.flyTo({
    center: [gps.currentPoint.value.lng, gps.currentPoint.value.lat],
    zoom: 14.5
  })
}

onMounted(() => {
  if (!mapContainer.value) return
  map = createMap(mapContainer.value)

  map.on('load', () => {
    if (!map) return
    initDriversLayer(map)
    updateDriverTarget(map, {
      driver_id: 'me-driver',
      lng: LOS_TEQUES_CENTER[0],
      lat: LOS_TEQUES_CENTER[1],
      heading: 0
    })

    if (isOnline.value) {
      void gps.start()
    }

    if (!rideChannel) {
      rideChannel = supabase
        .channel('driver-ride-offers')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'rides',
            filter: 'status=eq.searching'
          },
          (payload) => {
            const r = payload.new as RideRow | null
            if (!r?.id) return
            showOffer({
              id: r.id,
              category: r.category || 'Rumbbo Go',
              price_usd: Number(r.price_usd ?? 4.5),
              payment_method: r.payment_method || 'Pago Móvil',
              passenger_name: 'Pasajero Rumbbo',
              passenger_rating: 4.9,
              passenger_trips: 12,
              pickup_eta: `${r.driver_eta_minutes ?? 3} min`,
              pickup_dist: '0.8 km',
              pickup_address: r.pickup_address || 'Los Teques',
              dropoff_eta: '10 min',
              dropoff_dist: '3.5 km',
              dropoff_address: r.dropoff_address || 'Destino'
            })
          }
        )
        .subscribe()
    }

    triggerTestOffer()
  })
})

onUnmounted(() => {
  clearOfferTimer()
  if (toastTimer !== null) clearTimeout(toastTimer)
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
  <div class="relative w-full h-screen overflow-hidden bg-rumbbo-surface select-none">
    <!-- Mapa en vivo -->
    <div ref="mapContainer" class="w-full h-full"></div>

    <!-- Header flotante Conductor -->
    <div class="absolute top-4 left-4 right-4 flex items-center justify-between z-20 pointer-events-none">
      <button
        @click="toggleOnline"
        class="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-full font-bold text-xs shadow-md transition"
        :class="isOnline ? 'bg-rumbbo-mint text-emerald-950' : 'bg-slate-800 text-white'"
      >
        <span
          class="w-2 h-2 rounded-full"
          :class="isOnline ? 'bg-emerald-900 animate-pulse' : 'bg-slate-400'"
        ></span>
        {{ isOnline ? (gps.wakeLockActive.value ? 'Conectado · Pantalla activa' : 'Conectado') : 'Offline' }}
      </button>

      <div class="pointer-events-auto bg-white shadow-md rounded-full px-4 py-2 flex items-center gap-1.5">
        <span class="text-xs text-rumbbo-muted font-medium">Hoy</span>
        <span class="font-display text-base font-extrabold text-rumbbo-blue">${{ todayEarnings.toFixed(2) }}</span>
      </div>

      <button
        @click="router.push('/driver-profile')"
        class="pointer-events-auto w-11 h-11 rounded-full bg-rumbbo-blue text-white font-extrabold text-sm shadow-md ring-2 ring-white flex items-center justify-center"
        aria-label="Perfil conductor"
      >
        CM
      </button>
    </div>

    <!-- Toast de confirmación -->
    <div
      v-if="statusToast"
      class="absolute top-20 left-4 right-4 z-30 bg-emerald-600 text-white text-sm font-semibold px-4 py-3 rounded-2xl shadow-lg text-center"
    >
      {{ statusToast }}
    </div>

    <!-- Control ETA manual exclusivo del conductor tras aceptar -->
    <div
      v-if="activeRideId && !currentOffer"
      class="fixed inset-x-0 bottom-0 z-30 bg-white rounded-t-3xl shadow-[0_-10px_35px_rgba(11,40,181,0.14)] px-5 pt-3 pb-6 border-t border-rumbbo-border space-y-3"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <Clock class="w-4 h-4 text-rumbbo-blue" />
          <span class="font-display text-sm font-extrabold text-rumbbo-ink">
            Tu ETA de llegada: {{ driverEtaMinutes }} min
          </span>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            @click="setManualEta(driverEtaMinutes - 1)"
            class="w-8 h-8 rounded-xl bg-rumbbo-surface font-extrabold text-rumbbo-ink"
          >
            -
          </button>
          <button
            @click="setManualEta(driverEtaMinutes + 1)"
            class="w-8 h-8 rounded-xl bg-rumbbo-surface font-extrabold text-rumbbo-ink"
          >
            +
          </button>
        </div>
      </div>

      <div class="grid grid-cols-5 gap-2">
        <button
          v-for="mins in ETA_PRESETS"
          :key="mins"
          @click="setManualEta(mins)"
          class="py-2 rounded-xl text-xs font-extrabold border transition"
          :class="
            driverEtaMinutes === mins
              ? 'bg-rumbbo-blue border-rumbbo-blue text-white'
              : 'bg-rumbbo-surface border-rumbbo-border text-rumbbo-ink'
          "
        >
          {{ mins }}m
        </button>
      </div>

      <button
        @click="triggerTestOffer"
        class="w-full bg-rumbbo-surface hover:bg-slate-200 text-rumbbo-ink font-bold py-3 rounded-2xl flex items-center justify-center gap-2 text-sm transition"
      >
        <BellRing class="w-4 h-4" />
        Simular otra solicitud
      </button>
    </div>

    <!-- Botón flotante para simular alerta cuando no hay oferta ni viaje activo -->
    <button
      v-if="!currentOffer && !activeRideId"
      @click="triggerTestOffer"
      class="absolute bottom-6 left-4 right-4 z-20 bg-rumbbo-blue hover:bg-rumbbo-blue-hover text-white font-bold py-3.5 rounded-2xl shadow-xl flex items-center justify-center gap-2 transition"
    >
      <BellRing class="w-4 h-4" />
      Simular solicitud de viaje
    </button>

    <!-- Botón centrar -->
    <button
      @click="centerMap"
      class="absolute right-4 z-20 w-11 h-11 rounded-full bg-white shadow-lg flex items-center justify-center text-rumbbo-blue transition"
      :class="currentOffer ? 'bottom-[380px]' : activeRideId ? 'bottom-48' : 'bottom-24'"
      aria-label="Centrar"
    >
      <Navigation class="w-5 h-5" />
    </button>

    <!-- Badge Zona alta demanda -->
    <div
      v-if="currentOffer"
      class="absolute bottom-[382px] left-4 z-20 bg-slate-900/90 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow flex items-center gap-1.5"
    >
      <Zap class="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
      Zona alta demanda · 1.2x
    </div>

    <!-- Bottom Sheet: Solicitud de viaje -->
    <div
      v-if="currentOffer"
      class="fixed inset-x-0 bottom-0 z-30 bg-white rounded-t-3xl shadow-[0_-10px_35px_rgba(11,40,181,0.14)] px-5 pt-2.5 pb-6 border-t border-rumbbo-border"
    >
      <div class="w-11 h-1.5 bg-slate-200 rounded-full mx-auto mb-3"></div>

      <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-3">
        <div
          class="h-full bg-rumbbo-blue transition-all duration-1000 ease-linear"
          :style="{ width: `${(countdown / 15) * 100}%` }"
        ></div>
      </div>

      <div class="flex items-start justify-between mb-3">
        <div>
          <div class="flex items-center gap-2 mb-1">
            <span class="text-xs font-bold text-rumbbo-blue bg-rumbbo-surface px-2.5 py-0.5 rounded-full">
              {{ currentOffer.category }}
            </span>
            <span class="text-xs font-bold text-amber-600">{{ countdown }} seg</span>
          </div>
          <h2 class="font-display text-xl font-extrabold text-rumbbo-ink">Solicitud de viaje</h2>
        </div>

        <div class="text-right">
          <p class="font-display text-2xl font-extrabold text-rumbbo-blue leading-tight">
            ${{ currentOffer.price_usd.toFixed(2) }}
          </p>
          <p class="text-xs text-rumbbo-muted font-medium">{{ currentOffer.payment_method }}</p>
        </div>
      </div>

      <div class="bg-rumbbo-surface border border-rumbbo-border rounded-2xl px-3.5 py-2.5 flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-full bg-rumbbo-blue text-white font-extrabold flex items-center justify-center">
            {{ currentOffer.passenger_name.charAt(0) }}
          </div>
          <div>
            <p class="text-sm font-bold text-rumbbo-ink">{{ currentOffer.passenger_name }}</p>
            <p class="text-xs text-rumbbo-muted flex items-center gap-1">
              {{ currentOffer.passenger_rating }}
              <Star class="w-3 h-3 fill-amber-400 text-amber-400" />
              · {{ currentOffer.passenger_trips }} viajes
            </p>
          </div>
        </div>

        <span class="text-xs font-bold bg-rumbbo-mint text-emerald-950 px-2.5 py-1 rounded-full">
          Verificada
        </span>
      </div>

      <div class="flex gap-3 mb-5">
        <div class="flex flex-col items-center pt-1.5">
          <span class="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
          <span class="w-0.5 h-9 bg-slate-200 my-1"></span>
          <span class="w-2.5 h-2.5 rounded-full bg-rumbbo-blue"></span>
        </div>

        <div class="flex-1 space-y-2.5 text-sm">
          <div>
            <p class="text-xs font-bold text-emerald-700">
              Recogida · {{ currentOffer.pickup_eta }} ({{ currentOffer.pickup_dist }})
            </p>
            <p class="font-semibold text-rumbbo-ink truncate">{{ currentOffer.pickup_address }}</p>
          </div>
          <div>
            <p class="text-xs font-bold text-rumbbo-blue">
              Destino · {{ currentOffer.dropoff_eta }} ({{ currentOffer.dropoff_dist }})
            </p>
            <p class="font-semibold text-rumbbo-ink truncate">{{ currentOffer.dropoff_address }}</p>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-3">
        <button
          @click="rejectOffer"
          class="col-span-1 bg-rumbbo-surface hover:bg-slate-200 text-rumbbo-ink font-bold py-3.5 rounded-2xl transition"
        >
          Omitir
        </button>
        <button
          :disabled="isAccepting"
          @click="acceptOffer"
          class="col-span-2 bg-rumbbo-blue hover:bg-rumbbo-blue-hover disabled:opacity-60 text-white font-bold py-3.5 rounded-2xl shadow-lg shadow-blue-900/20 flex items-center justify-center gap-2 transition"
        >
          <CheckCircle2 class="w-5 h-5" />
          {{ isAccepting ? 'Aceptando...' : 'Aceptar viaje' }}
        </button>
      </div>
    </div>
  </div>
</template>