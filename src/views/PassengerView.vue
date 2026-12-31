<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import * as turf from '@turf/turf'
import * as maplibregl from 'maplibre-gl'
import {
  Menu, UserCheck, LocateFixed, Crosshair, MapPin, Plus, Wallet, X, Search, CheckCircle2
} from 'lucide-vue-next'
import CarVector from '../components/CarVector.vue'
import PinConfirmSheet from '../components/PinConfirmSheet.vue'
import PagoMovilGateModal, {
  type DriverPagoMovilInfo,
  type PagoMovilConfirmPayload
} from '../components/PagoMovilGateModal.vue'
import {
  createMap, initDriversLayer, updateDriverTarget, stopAnimationLoop,
  getRoute, setRouteLayer, setRouteEndpoints, setUserLocationMarker, LOS_TEQUES_CENTER
} from '../services/mapService'
import {
  CAR_CATEGORY_ORDER, CAR_TARIFFS, MAX_LUGGAGE_PER_RIDE, MAX_PASSENGERS_PER_RIDE,
  calculateCarFare, loadAdminTariffConfig, type CarCategory
} from '../services/pricingService'
import {
  searchPlaces, buildConfirmPrompt, confirmPlaceSelection, type PlaceSuggestion, type SearchScope
} from '../services/geocodingService'
import { searchPlacesDebounced, type HybridPlace } from '../services/hybridGeocodingService'
import { fetchBcvRate, fetchDriverPagoMovil } from '../services/driverPaymentService'
import { usePassengerRideFlow } from '../composables/usePassengerRideFlow'
import { useRealtimeGps } from '../composables/useRealtimeGps'
import { supabase } from '../lib/supabase'

type WazeContextTag = 'all' | 'barrio' | 'calle' | 'ref'

const router = useRouter()
const mapContainer = ref<HTMLElement | null>(null)
const searchInputRef = ref<HTMLInputElement | null>(null)

let map: maplibregl.Map | null = null
let demoInterval: number | null = null
let noticeTimer: number | null = null
let searchDebounceTimer: number | null = null
let searchAbortController: AbortController | null = null
let cancelHybridSearch: (() => void) | null = null
let activePinClickHandler: ((e: maplibregl.MapMouseEvent) => void) | null = null

const { pendingCancelFeeUsd, isSubmittingRide, syncPendingFee, createRideDraftAndNavigate } =
  usePassengerRideFlow()

const demoDriversCount = ref(0)
const pickupLabel = ref('Mi ubicación · GPS en vivo')
const pickupCoords = ref<[number, number] | null>(null)
const pickupNote = ref('')
const dropoffLabel = ref('')
const dropoffCoords = ref<[number, number] | null>(null)
const dropoffNote = ref('')

const searchQuery = ref('')
const searchResults = ref<PlaceSuggestion[]>([])
const isSearchingPlaces = ref(false)
const searchScopeHint = ref<SearchScope>('auto')
const wazeContextTag = ref<WazeContextTag>('all')
const searchEmptyNotice = ref<string | null>(null)
const keyboardOffset = ref(0)
const showSearchModal = ref(false)
const searchTarget = ref<'pickup' | 'dropoff'>('dropoff')

const showPinSheet = ref(false)
const pendingPinTarget = ref<'pickup' | 'dropoff'>('dropoff')
const pendingPinLabel = ref('')
const pendingPinCoords = ref<{ lat: number; lng: number }>({
  lat: LOS_TEQUES_CENTER[1],
  lng: LOS_TEQUES_CENTER[0]
})
const pendingPinNote = ref('')

const showPagoMovilGate = ref(false)
const bcvRate = ref(52.0)
const driverPagoMovil = ref<DriverPagoMovilInfo>({
  bank: 'Por asignar',
  phone: '—',
  idNumber: '—',
  holderName: 'Conductor Rumbbo'
})
const hasDriverPagoMovil = ref(false)

const pinMode = ref<'none' | 'pickup' | 'dropoff'>('none')
const selectedCategory = ref<CarCategory>('go')
const paymentMethod = ref('Pago Móvil / Efectivo')
const routeInfo = ref<{ distanceKm: number; durationMin: number } | null>(null)
const gpsNotice = ref<string | null>(null)
const gpsPulseCount = ref(0)
const adminTariff = ref(loadAdminTariffConfig())

const isPagoMovilMethod = computed(() =>
  paymentMethod.value.toLowerCase().includes('pago móvil') ||
  paymentMethod.value.toLowerCase().includes('pago movil')
)

const activeOrigin = computed<[number, number]>(() =>
  pickupCoords.value ?? [gps.currentPoint.value.lng, gps.currentPoint.value.lat]
)

const filteredSearchResults = computed(() =>
  searchScopeHint.value === 'auto'
    ? searchResults.value
    : searchResults.value.filter((item) => item.scope === searchScopeHint.value)
)

const confirmPrompt = computed(() =>
  buildConfirmPrompt(searchQuery.value, filteredSearchResults.value)
)

const quotedOptions = computed(() => {
  const distanceKm = routeInfo.value && dropoffCoords.value ? routeInfo.value.distanceKm : 0
  const durationMin = routeInfo.value && dropoffCoords.value ? routeInfo.value.durationMin : 0
  const penaltyUsd = pendingCancelFeeUsd.value

  return CAR_CATEGORY_ORDER.map((category) => {
    const tariff = CAR_TARIFFS[category]
    const quote = calculateCarFare({
      category, distanceKm, durationMin, config: adminTariff.value, promoDiscountUsd: 0
    })
    return {
      ...tariff,
      quote: {
        ...quote,
        baseFareUsd: quote.finalUsd,
        cancelFeeUsd: penaltyUsd,
        finalUsd: Number((quote.finalUsd + penaltyUsd).toFixed(2))
      }
    }
  })
})

const activeOption = computed(
  () => quotedOptions.value.find((opt) => opt.id === selectedCategory.value) ?? quotedOptions.value[0]
)

const gps = useRealtimeGps({
  role: 'passenger',
  onPoint: (pt) => {
    if (!map || !map.isStyleLoaded()) return
    const origin = pickupCoords.value ?? ([pt.lng, pt.lat] as [number, number])
    setUserLocationMarker(map, origin, pickupCoords.value ? 'Recogida confirmada' : 'Mi ubicación')
    if (!pickupCoords.value && !gps.manualOverride.value && !dropoffCoords.value && !showSearchModal.value && !showPinSheet.value) {
      map.easeTo({ center: origin, zoom: 15.2, duration: 450 })
    }
    if (dropoffCoords.value) void drawRouteFrom(origin, dropoffCoords.value)
  }
})

const setNotice = (msg: string | null, autoHideMs?: number) => {
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  gpsNotice.value = msg
  if (msg && autoHideMs) {
    noticeTimer = window.setTimeout(() => { gpsNotice.value = null }, autoHideMs)
  }
}

const drawRouteFrom = async (origin: [number, number], dest: [number, number]) => {
  if (!map || !map.isStyleLoaded()) return
  if (!routeInfo.value) {
    const straightKm = turf.distance(turf.point(origin), turf.point(dest), { units: 'kilometers' })
    const distanceKm = Math.max(0.8, Math.round(straightKm * 1.25 * 10) / 10)
    routeInfo.value = { distanceKm, durationMin: Math.max(4, Math.round((distanceKm / 32) * 60)) }
  }
  setRouteEndpoints(map, origin, dest)
  const route = await getRoute(origin, dest)
  routeInfo.value = { distanceKm: route.distanceKm, durationMin: route.durationMin }
  setRouteLayer(map, 'rumbbo-route', 'rumbbo-route-line', route.geometry)
  const bounds = new maplibregl.LngLatBounds()
  bounds.extend(origin)
  bounds.extend(dest)
  map.fitBounds(bounds, { padding: { top: 115, bottom: 505, left: 45, right: 45 }, maxZoom: 15, duration: 550 })
}

const clearPinListener = () => {
  if (map && activePinClickHandler) map.off('click', activePinClickHandler)
  activePinClickHandler = null
  if (map) map.getCanvas().style.cursor = ''
}

const openPinConfirmation = (params: { target: 'pickup' | 'dropoff'; label: string; coords: { lat: number; lng: number }; note?: string }) => {
  clearPinListener()
  pinMode.value = 'none'
  pendingPinTarget.value = params.target
  pendingPinLabel.value = params.label
  pendingPinCoords.value = params.coords
  pendingPinNote.value = params.note ?? ''
  showSearchModal.value = false
  keyboardOffset.value = 0
  showPinSheet.value = true
}

const armMapPin = (mode: 'pickup' | 'dropoff') => {
  if (!map) return
  clearPinListener()
  showSearchModal.value = false
  pinMode.value = mode
  setNotice(mode === 'pickup' ? 'Toca el mapa para fijar origen' : 'Toca el mapa para fijar destino')
  map.getCanvas().style.cursor = 'crosshair'
  const handler = (e: maplibregl.MapMouseEvent) => {
    clearPinListener()
    setNotice(null)
    openPinConfirmation({
      target: mode,
      label: searchQuery.value.trim() || `Pin (${e.lngLat.lat.toFixed(4)}, ${e.lngLat.lng.toFixed(4)})`,
      coords: { lat: e.lngLat.lat, lng: e.lngLat.lng },
      note: mode === 'pickup' ? pickupNote.value : dropoffNote.value
    })
  }
  activePinClickHandler = handler
  map.once('click', handler)
}

const handleConfirmPinSheet = (payload: { lat: number; lng: number; referenceNote: string; resolvedLabel?: string }) => {
  const coords: [number, number] = [payload.lng, payload.lat]
  const label = payload.resolvedLabel?.trim() || pendingPinLabel.value.trim() || 'Ubicación confirmada'
  if (pendingPinTarget.value === 'pickup') {
    pickupCoords.value = coords
    pickupNote.value = payload.referenceNote
    pickupLabel.value = payload.referenceNote ? `${label} · ${payload.referenceNote}` : label
    gps.setManualPickup(coords[0], coords[1])
    if (map?.isStyleLoaded()) setUserLocationMarker(map, coords, 'Recogida confirmada')
    if (dropoffCoords.value) void drawRouteFrom(coords, dropoffCoords.value)
  } else {
    dropoffCoords.value = coords
    dropoffNote.value = payload.referenceNote
    dropoffLabel.value = payload.referenceNote ? `${label} · ${payload.referenceNote}` : label
    void confirmPlaceSelection({ id: `pin-${Date.now()}`, label: dropoffLabel.value, coords, source: 'catalog', scope: 'local', kind: 'place', score: 140 })
    void drawRouteFrom(activeOrigin.value, coords)
  }
  showPinSheet.value = false
  setNotice('Ubicación exacta confirmada', 1800)
}

const useLiveGpsNow = async () => {
  clearPinListener()
  pinMode.value = 'none'
  pickupCoords.value = null
  const ok = await gps.forceRefresh()
  gpsPulseCount.value += 1
  const coords: [number, number] = [gps.currentPoint.value.lng, gps.currentPoint.value.lat]
  if (map?.isStyleLoaded()) {
    setUserLocationMarker(map, coords, 'Mi ubicación')
    map.easeTo({ center: coords, zoom: ok ? 15.2 : 14.5, duration: 500 })
    if (dropoffCoords.value) void drawRouteFrom(coords, dropoffCoords.value)
  }
  pickupLabel.value = `Mi ubicación · GPS #${gpsPulseCount.value}`
  setNotice(ok ? 'Ubicación actualizada' : 'GPS no disponible', 2000)
}

const mapHybridToSuggestion = (row: HybridPlace): PlaceSuggestion => {
  const distKm = row.distanceKm ?? turf.distance(turf.point(activeOrigin.value), turf.point([row.lng, row.lat]), { units: 'kilometers' })
  return {
    id: row.id,
    catalogId: row.source === 'local' ? row.id.replace(/^local-/, '') : undefined,
    label: row.name,
    subtitle: row.zone ?? (row.source === 'local' ? 'Capa local' : 'Geoapify'),
    coords: [row.lng, row.lat],
    source: row.source === 'local' ? 'catalog' : 'fallback',
    scope: distKm <= 12 ? 'local' : distKm <= 48 ? 'medium' : 'national',
    kind: 'place',
    score: row.source === 'local' ? 140 : 80
  }
}

const runPlaceSearch = async (query: string) => {
  searchAbortController?.abort()
  cancelHybridSearch?.()
  searchAbortController = new AbortController()
  isSearchingPlaces.value = true
  searchEmptyNotice.value = null
  const trimmed = query.trim()
  if (trimmed.length < 2) {
    searchResults.value = []
    isSearchingPlaces.value = false
    return
  }
  cancelHybridSearch = searchPlacesDebounced(trimmed, activeOrigin.value, async (rows) => {
    const combined = rows.map(mapHybridToSuggestion)
    if (combined.length < 3) {
      const extra = await searchPlaces(trimmed, { near: activeOrigin.value, scope: searchScopeHint.value, signal: searchAbortController?.signal })
      for (const item of extra) if (!combined.some((c) => c.label === item.label)) combined.push(item)
    }
    searchResults.value = combined
    isSearchingPlaces.value = false
    if (!combined.length) searchEmptyNotice.value = `Sin resultados para "${trimmed}".`
  }, 220)
}

watch(searchQuery, (val) => {
  if (!showSearchModal.value) return
  if (searchDebounceTimer !== null) clearTimeout(searchDebounceTimer)
  searchDebounceTimer = window.setTimeout(() => void runPlaceSearch(val), 220)
})

watch(showSearchModal, (open) => {
  if (open) {
    const vv = window.visualViewport
    keyboardOffset.value = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0
    void nextTick(() => searchInputRef.value?.focus({ preventScroll: true }))
  } else {
    keyboardOffset.value = 0
  }
})

const openSearchModal = (target: 'pickup' | 'dropoff' = 'dropoff') => {
  searchTarget.value = target
  searchQuery.value = target === 'dropoff' ? dropoffLabel.value : ''
  showSearchModal.value = true
  void runPlaceSearch(searchQuery.value)
}

const selectPlace = (place: PlaceSuggestion, shouldLearn = false) => {
  if (shouldLearn || place.source === 'catalog') void confirmPlaceSelection(place, searchQuery.value.trim() || undefined)
  openPinConfirmation({ target: searchTarget.value, label: place.label, coords: { lat: place.coords[1], lng: place.coords[0] }, note: place.subtitle ?? '' })
}

const finalizeRideDraft = async (paymentMeta?: PagoMovilConfirmPayload) => {
  if (!dropoffCoords.value || !dropoffLabel.value.trim()) {
    openSearchModal('dropoff')
    return
  }
  const q = activeOption.value.quote
  await createRideDraftAndNavigate({
    originLabel: pickupLabel.value,
    originCoords: activeOrigin.value,
    pickupNote: pickupNote.value,
    destinationLabel: dropoffLabel.value,
    destinationCoords: dropoffCoords.value,
    dropoffNote: dropoffNote.value,
    categoryId: activeOption.value.id,
    maxPassengers: activeOption.value.maxPassengers,
    maxLuggage: activeOption.value.maxLuggage,
    quote: q,
    paymentMethod: paymentMethod.value,
    paymentMeta,
    driverPagoMovil: hasDriverPagoMovil.value ? driverPagoMovil.value : null
  })
  showPagoMovilGate.value = false
  router.push('/ride-active')
}

const requestRide = async () => {
  if (!dropoffCoords.value || !dropoffLabel.value.trim()) {
    openSearchModal('dropoff')
    return
  }
  if (isPagoMovilMethod.value) {
    const [pagoRes, rate] = await Promise.all([fetchDriverPagoMovil(), fetchBcvRate(bcvRate.value)])
    driverPagoMovil.value = pagoRes.info
    hasDriverPagoMovil.value = pagoRes.fromSupabase
    bcvRate.value = rate
    showPagoMovilGate.value = true
    return
  }
  await finalizeRideDraft()
}

const syncStorageState = () => {
  adminTariff.value = loadAdminTariffConfig()
  syncPendingFee()
}

onMounted(() => {
  syncStorageState()
  window.addEventListener('storage', syncStorageState)
  if (!mapContainer.value) return
  map = createMap(mapContainer.value)
  map.on('load', () => {
    if (!map) return
    initDriversLayer(map)
    setUserLocationMarker(map, activeOrigin.value, 'Mi ubicación')
    map.easeTo({ center: activeOrigin.value, zoom: 15, duration: 0 })
    const demoCars = [
      { id: 'demo-1', lng: LOS_TEQUES_CENTER[0] - 0.004, lat: LOS_TEQUES_CENTER[1] + 0.002 },
      { id: 'demo-2', lng: LOS_TEQUES_CENTER[0] + 0.003, lat: LOS_TEQUES_CENTER[1] - 0.001 }
    ]
    demoDriversCount.value = demoCars.length
    demoCars.forEach((c) => updateDriverTarget(map!, { driver_id: c.id, lng: c.lng, lat: c.lat, heading: 0 }))
    demoInterval = window.setInterval(() => {
      demoCars.forEach((c) => {
        c.lng += (Math.random() - 0.45) * 0.0008
        c.lat += (Math.random() - 0.45) * 0.0008
        updateDriverTarget(map!, { driver_id: c.id, lng: c.lng, lat: c.lat, heading: 0 })
      })
    }, 1600)
    void gps.start()
  })
})

onUnmounted(() => {
  clearPinListener()
  cancelHybridSearch?.()
  window.removeEventListener('storage', syncStorageState)
  if (demoInterval !== null) clearInterval(demoInterval)
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  if (searchDebounceTimer !== null) clearTimeout(searchDebounceTimer)
  searchAbortController?.abort()
  stopAnimationLoop()
  map?.remove()
})
</script>

<template>
  <div class="relative w-full h-dvh overflow-hidden bg-rumbbo-surface select-none">
    <div ref="mapContainer" class="w-full h-full"></div>

    <div class="absolute top-4 left-4 right-4 flex items-center justify-between z-20 pointer-events-none">
      <button @click="router.push('/history')" class="w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center text-rumbbo-ink pointer-events-auto">
        <Menu class="w-5 h-5" />
      </button>
      <div class="bg-white shadow-md rounded-full px-5 py-2 flex items-center gap-2 pointer-events-auto">
        <img src="/rumbbo-icon.png" alt="Rumbbo" class="w-5 h-5 rounded-md object-cover" />
        <span class="font-display font-extrabold text-rumbbo-blue tracking-tight text-base">Rumbbo</span>
      </div>
      <button @click="router.push('/login')" class="relative w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center text-rumbbo-ink pointer-events-auto">
        <UserCheck class="w-5 h-5" />
        <span class="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white"></span>
      </button>
    </div>

    <div class="absolute top-20 right-4 z-20 flex flex-col items-end gap-1.5">
      <div v-if="routeInfo" class="bg-slate-900/90 text-white text-xs font-semibold px-3 py-1.5 rounded-full shadow">
        {{ routeInfo.durationMin }} min · {{ routeInfo.distanceKm }} km · {{ demoDriversCount }} cerca
      </div>
      <div v-if="gpsNotice" class="bg-amber-500 text-slate-950 text-[11px] font-bold px-2.5 py-1 rounded-full shadow">
        {{ gpsNotice }}
      </div>
    </div>

    <div class="absolute bottom-[495px] right-4 z-20 flex flex-col gap-2">
      <button @click="armMapPin('pickup')" class="w-11 h-11 rounded-full shadow-lg flex items-center justify-center border bg-white text-rumbbo-ink">
        <Crosshair class="w-5 h-5" />
      </button>
      <button :disabled="gps.isLocating.value" @click="useLiveGpsNow" class="w-11 h-11 rounded-full bg-white shadow-lg flex items-center justify-center text-rumbbo-blue border">
        <LocateFixed class="w-5 h-5" :class="{ 'animate-spin': gps.isLocating.value }" />
      </button>
    </div>

    <div class="absolute bottom-0 inset-x-0 z-30 bg-white rounded-t-3xl shadow-[0_-10px_35px_rgba(11,40,181,0.12)] px-4 pt-2.5 pb-5 border-t border-rumbbo-border">
      <div class="w-11 h-1.5 bg-slate-200 rounded-full mx-auto mb-3"></div>
      <div class="bg-rumbbo-surface rounded-2xl px-3.5 py-2.5 border border-rumbbo-border flex items-center gap-3 mb-3.5">
        <div class="flex flex-col items-center gap-1 py-1">
          <span class="w-2.5 h-2.5 rounded-full bg-rumbbo-blue"></span>
          <span class="w-0.5 h-5 bg-slate-300"></span>
          <span class="w-2.5 h-2.5 rounded-full bg-slate-900"></span>
        </div>
        <div class="flex-1 min-w-0">
          <button @click="openSearchModal('pickup')" class="w-full text-left pb-1.5 border-b border-slate-200/80">
            <p class="text-xs text-rumbbo-muted truncate">{{ pickupLabel }}</p>
          </button>
          <button @click="openSearchModal('dropoff')" class="w-full text-left pt-1.5">
            <p class="text-sm font-bold truncate" :class="dropoffLabel ? 'text-rumbbo-ink' : 'text-slate-400 font-medium'">
              {{ dropoffLabel || '¿A dónde vas?' }}
            </p>
          </button>
        </div>
        <button @click="openSearchModal('dropoff')" class="w-9 h-9 rounded-full bg-white border flex items-center justify-center">
          <Plus class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-2 mb-3">
        <button
          v-for="opt in quotedOptions"
          :key="opt.id"
          @click="selectedCategory = opt.id"
          class="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl border text-left"
          :class="selectedCategory === opt.id ? 'border-rumbbo-blue bg-rumbbo-surface/70 ring-1 ring-rumbbo-blue' : 'border-rumbbo-border bg-white'"
        >
          <div class="flex items-center gap-3">
            <div class="w-12 h-10 rounded-xl flex items-center justify-center" :class="selectedCategory === opt.id ? 'bg-rumbbo-blue text-white' : 'bg-rumbbo-surface text-rumbbo-ink'">
              <CarVector :variant="opt.id" />
            </div>
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-sm font-bold text-rumbbo-ink">{{ opt.name }}</span>
                <span class="text-xs font-semibold text-emerald-600">{{ opt.eta }}</span>
              </div>
              <p class="text-xs text-rumbbo-muted">{{ opt.modelLabel }}</p>
            </div>
          </div>
          <p class="font-display text-base font-extrabold" :class="selectedCategory === opt.id ? 'text-rumbbo-blue' : 'text-rumbbo-ink'">
            ${{ opt.quote.finalUsd.toFixed(2) }}
          </p>
        </button>
      </div>

      <div v-if="pendingCancelFeeUsd > 0" class="mb-2.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-[11px] font-semibold flex items-center justify-between">
        <span>Recargo pendiente por cancelación previa</span>
        <span class="font-mono font-extrabold">+${{ pendingCancelFeeUsd.toFixed(2) }}</span>
      </div>

      <div class="flex items-center justify-between text-xs font-semibold mb-3 px-1">
        <button @click="router.push('/payments')" class="flex items-center gap-1.5 text-rumbbo-ink">
          <Wallet class="w-4 h-4 text-rumbbo-blue" />
          <span>{{ paymentMethod }}</span>
        </button>
        <span class="text-[11px] text-rumbbo-muted">Salida inmediata</span>
      </div>

      <button
        :disabled="isSubmittingRide"
        @click="requestRide"
        style="background-color: #0b28b5; color: #ffffff;"
        class="w-full font-display font-bold py-3.5 rounded-2xl shadow-lg shadow-blue-900/20 disabled:opacity-70"
      >
        {{ dropoffLabel ? `Pedir ${activeOption.name} · $${activeOption.quote.finalUsd.toFixed(2)}` : 'Elige un destino para pedir' }}
      </button>
    </div>

    <div v-if="showSearchModal" class="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end" :style="{ paddingBottom: `${keyboardOffset}px` }" @click.self="showSearchModal = false">
      <div class="w-full bg-white rounded-t-3xl p-4 space-y-2.5 flex flex-col max-h-[78dvh] overflow-hidden">
        <div class="flex items-center justify-between">
          <h3 class="font-display text-base font-bold text-rumbbo-ink">{{ searchTarget === 'pickup' ? '¿Dónde te recogemos?' : '¿A dónde vas?' }}</h3>
          <button type="button" @click="showSearchModal = false" class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"><X class="w-4 h-4" /></button>
        </div>
        <form @submit.prevent="runPlaceSearch(searchQuery)" class="flex gap-2">
          <input ref="searchInputRef" v-model="searchQuery" type="text" placeholder="Buscar lugar..." class="flex-1 px-3.5 py-2.5 rounded-2xl bg-rumbbo-surface border border-rumbbo-border text-sm outline-none" />
          <button type="submit" style="background-color: #0b28b5; color: #ffffff;" class="px-3 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-1"><Search class="w-4 h-4" />Buscar</button>
          <button type="button" @pointerdown.prevent="armMapPin(searchTarget)" class="px-3 py-2.5 rounded-2xl bg-rumbbo-surface border text-rumbbo-blue text-xs font-bold flex items-center gap-1"><MapPin class="w-4 h-4" />Pin</button>
        </form>
        <button v-if="confirmPrompt?.isConfirmPrompt && !isSearchingPlaces" type="button" @pointerdown.prevent="selectPlace(confirmPrompt.place, true)" class="w-full px-3.5 py-2.5 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-between text-left">
          <span class="text-xs font-bold text-rumbbo-ink truncate">{{ confirmPrompt.place.label }}</span>
          <span class="px-2.5 py-1 rounded-full bg-rumbbo-blue text-white text-[11px] font-bold flex items-center gap-1"><CheckCircle2 class="w-3.5 h-3.5" />Confirmar</span>
        </button>
        <p v-if="isSearchingPlaces" class="text-xs text-rumbbo-muted">Buscando...</p>
        <p v-else-if="searchEmptyNotice" class="text-xs font-semibold text-amber-700">{{ searchEmptyNotice }}</p>
        <div class="space-y-1.5 overflow-y-auto no-scrollbar flex-1">
          <button v-for="place in filteredSearchResults" :key="place.id" type="button" @pointerdown.prevent="selectPlace(place, place.source === 'catalog')" class="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-rumbbo-surface flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-sm font-semibold text-rumbbo-ink truncate">{{ place.label }}</p>
              <p v-if="place.subtitle" class="text-[11px] text-rumbbo-muted truncate">{{ place.subtitle }}</p>
            </div>
          </button>
        </div>
      </div>
    </div>

    <div v-if="showPinSheet" class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end" @click.self="showPinSheet = false">
      <div class="w-full bg-white rounded-t-3xl p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-display text-base font-bold text-rumbbo-ink">Confirma {{ pendingPinTarget === 'pickup' ? 'recogida' : 'destino' }}</h3>
          <button type="button" @click="showPinSheet = false" class="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"><X class="w-4 h-4" /></button>
        </div>
        <PinConfirmSheet :model-value="pendingPinCoords" :reference-note="pendingPinNote" :place-label="pendingPinLabel" :search-query-used="searchQuery" @update:model-value="pendingPinCoords = $event" @confirm="handleConfirmPinSheet" />
      </div>
    </div>

    <PagoMovilGateModal
      :open="showPagoMovilGate"
      :amount-usd="activeOption.quote.finalUsd"
      :bcv-rate="bcvRate"
      :driver-info="driverPagoMovil"
      :is-submitting="isSubmittingRide"
      @close="showPagoMovilGate = false"
      @confirm="finalizeRideDraft"
    />
  </div>
</template>