<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import * as maplibregl from 'maplibre-gl'
import * as turf from '@turf/turf'
import { MapPin, Navigation, BookmarkPlus, Check } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'

const props = defineProps<{
  modelValue: { lat: number; lng: number }
  referenceNote?: string
  placeLabel?: string
  searchQueryUsed?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: { lat: number; lng: number }): void
  (e: 'update:referenceNote', value: string): void
  (
    e: 'confirm',
    payload: {
      lat: number
      lng: number
      referenceNote: string
      resolvedLabel: string
      saveToCatalog: boolean
    }
  ): void
}>()

const GEOAPIFY_KEY = import.meta.env.VITE_GEOAPIFY_KEY as string | undefined

const containerRef = ref<HTMLDivElement | null>(null)
const note = ref(props.referenceNote ?? '')
const resolvedLabel = ref(props.placeLabel || 'Punto en el mapa')
const saveToCatalog = ref(true)
const isMoving = ref(false)
const isResolving = ref(false)
const centerCoords = ref<{ lat: number; lng: number }>({ ...props.modelValue })

let map: maplibregl.Map | null = null
let reverseTimer: number | null = null
let ignoreNextMove = false

const distanceMeters = computed(() => {
  const meters = turf.distance(
    turf.point([props.modelValue.lng, props.modelValue.lat]),
    turf.point([centerCoords.value.lng, centerCoords.value.lat]),
    { units: 'meters' }
  )
  return Math.round(meters)
})

watch(
  () => props.referenceNote,
  (val) => {
    if (val !== undefined && val !== note.value) note.value = val
  }
)

watch(
  () => props.placeLabel,
  (val) => {
    if (val) resolvedLabel.value = val
  }
)

watch(note, (val) => emit('update:referenceNote', val))

watch(
  () => props.modelValue,
  (coords) => {
    centerCoords.value = { ...coords }
    if (!map) return
    ignoreNextMove = true
    map.easeTo({ center: [coords.lng, coords.lat], duration: 300 })
  }
)

const resolveReversePlace = async (lng: number, lat: number) => {
  isResolving.value = true
  try {
    // 1) Revisa si hay un punto local cercano en Supabase
    const { data: localRows } = await supabase.rpc('search_places_local', {
      query_text: '',
      ref_lng: lng,
      ref_lat: lat,
      max_results: 1
    })

    const first = Array.isArray(localRows) ? localRows[0] : null
    if (first && Number(first.dist_km) <= 0.12) {
      resolvedLabel.value = first.name
      return
    }

    // 2) Respaldo reverse Geoapify si existe API key
    if (GEOAPIFY_KEY) {
      const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&lang=es&limit=1&apiKey=${GEOAPIFY_KEY}`
      const res = await fetch(url)
      if (res.ok) {
        const json = await res.json()
        const p = json.features?.[0]?.properties
        const label = p?.address_line1 || p?.street || p?.suburb
        if (label) {
          resolvedLabel.value = label
          return
        }
      }
    }

    resolvedLabel.value = `Sector ${lat.toFixed(4)}, ${lng.toFixed(4)}`
  } catch {
    resolvedLabel.value = `Sector ${lat.toFixed(4)}, ${lng.toFixed(4)}`
  } finally {
    isResolving.value = false
  }
}

const onConfirm = async () => {
  const { lat, lng } = centerCoords.value
  const cleanNote = note.value.trim()

  emit('update:modelValue', { lat, lng })

  if (saveToCatalog.value) {
    try {
      await supabase.rpc('upsert_place_from_pin', {
        p_name: resolvedLabel.value,
        p_zone: cleanNote || null,
        p_alias: props.searchQueryUsed || null,
        p_lat: lat,
        p_lng: lng,
        p_verified: false
      })
    } catch {
      // No bloquea el viaje si no hay conexión
    }
  }

  emit('confirm', {
    lat,
    lng,
    referenceNote: cleanNote,
    resolvedLabel: resolvedLabel.value,
    saveToCatalog: saveToCatalog.value
  })
}

onMounted(() => {
  if (!containerRef.value) return

  map = new maplibregl.Map({
    container: containerRef.value,
    style: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    center: [centerCoords.value.lng, centerCoords.value.lat],
    zoom: 16
  })

  map.on('movestart', () => {
    isMoving.value = true
  })

  map.on('moveend', () => {
    isMoving.value = false
    if (!map) return
    const c = map.getCenter()
    centerCoords.value = { lat: c.lat, lng: c.lng }

    if (ignoreNextMove) {
      ignoreNextMove = false
      return
    }

    if (reverseTimer !== null) window.clearTimeout(reverseTimer)
    reverseTimer = window.setTimeout(() => {
      void resolveReversePlace(c.lng, c.lat)
    }, 350)
  })
})

onUnmounted(() => {
  if (reverseTimer !== null) window.clearTimeout(reverseTimer)
  map?.remove()
  map = null
})
</script>

<template>
  <div class="space-y-3">
    <div class="relative w-full h-64 rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref="containerRef" class="w-full h-full"></div>

      <!-- Pin fijo al centro estilo Waze -->
      <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center -mt-6">
        <div
          class="px-2.5 py-1 rounded-full bg-slate-950/90 text-white text-[11px] font-bold shadow mb-1.5 max-w-[230px] truncate transition-transform"
          :class="isMoving ? 'scale-95 opacity-85' : 'scale-100'"
        >
          {{ isResolving ? 'Detectando sector...' : resolvedLabel }}
        </div>
        <div
          class="w-10 h-10 rounded-full bg-blue-700 text-white shadow-xl border-2 border-white flex items-center justify-center transition-transform"
          :class="isMoving ? '-translate-y-2 scale-110' : 'translate-y-0'"
        >
          <MapPin class="w-5 h-5" />
        </div>
        <div class="w-2.5 h-1 bg-slate-950/40 rounded-full mt-0.5"></div>
      </div>

      <div class="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
        <span class="bg-white/95 text-slate-800 text-[10px] font-bold px-2.5 py-1 rounded-full shadow flex items-center gap-1">
          <Navigation class="w-3 h-3 text-blue-700" />
          {{ isMoving ? 'Ajustando...' : `${distanceMeters} m del punto inicial` }}
        </span>
        <span class="bg-slate-900/80 text-white text-[10px] font-mono px-2 py-1 rounded-full">
          {{ centerCoords.lat.toFixed(4) }}, {{ centerCoords.lng.toFixed(4) }}
        </span>
      </div>
    </div>

    <input
      v-model="note"
      type="text"
      maxlength="120"
      placeholder="Referencia Waze (ej. portón marrón, frente al abasto)"
      class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-blue-700"
    />

    <button
      type="button"
      @click="saveToCatalog = !saveToCatalog"
      class="w-full px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition"
      :class="
        saveToCatalog
          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
          : 'bg-slate-50 border-slate-200 text-slate-600'
      "
    >
      <span class="flex items-center gap-1.5">
        <BookmarkPlus class="w-4 h-4" />
        Aportar este punto al mapa comunitario de Rumbbo
      </span>
      <span class="inline-flex items-center gap-1 font-bold">
        <Check v-if="saveToCatalog" class="w-3.5 h-3.5" />
        {{ saveToCatalog ? 'Activo' : 'No' }}
      </span>
    </button>

    <button
      type="button"
      @click="onConfirm"
      class="w-full py-3 rounded-xl bg-blue-700 text-white font-bold text-sm shadow-lg"
    >
      Confirmar ubicación exacta
    </button>
  </div>
</template>