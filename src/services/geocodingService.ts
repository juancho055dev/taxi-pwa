import { supabase } from '../lib/supabase'

export type SearchScope = 'auto' | 'local' | 'medium' | 'national'
export type PlaceKind = 'place' | 'road' | 'intersection'

export interface PlaceSuggestion {
  id: string
  catalogId?: string
  label: string
  subtitle?: string
  coords: [number, number] // [lng, lat]
  source: 'catalog' | 'photon' | 'pelias' | 'nominatim' | 'arcgis' | 'fallback'
  scope: Exclude<SearchScope, 'auto'>
  kind: PlaceKind
  roadRef?: string
  distanceKm?: number
  score: number
}

export interface SearchPlacesOptions {
  near?: [number, number]
  scope?: SearchScope
  signal?: AbortSignal
}

export interface CandidatePrompt {
  isConfirmPrompt: boolean
  title: string
  place: PlaceSuggestion
}

const DEFAULT_NEAR: [number, number] = [-67.001, 10.339] // Los Teques
const CACHE_TTL_MS = 1000 * 60 * 5
const SESSION_CACHE = new Map<string, { expiresAt: number; items: PlaceSuggestion[] }>()

const VZ_BBOX = {
  minLng: -73.45,
  minLat: 0.6,
  maxLng: -59.75,
  maxLat: 12.25
}

const ROAD_REGEX =
  /\b(calle|clle|carrera|cra\.?|carr\.?|carretera|ctra\.?|via|vía|vereda|camino|callej[oó]n|autopista|aut\.?|troncal|ramal|km\.?|kil[oó]metro|av\.?|avenida|sector|sec\.?|barrio|b\/|redoma|distribuidor|vuelta|curva)\b/i

const INTERSECTION_REGEX = /\b(con|esq\.?|esquina|y|x|entre)\b/i

function isInsideVenezuela(lng: number, lat: number): boolean {
  return (
    lng >= VZ_BBOX.minLng &&
    lng <= VZ_BBOX.maxLng &&
    lat >= VZ_BBOX.minLat &&
    lat <= VZ_BBOX.maxLat
  )
}

function expandAbbreviations(value: string): string {
  return value
    .replace(/\bav\.?\b/gi, 'avenida')
    .replace(/\bclle\.?\b/gi, 'calle')
    .replace(/\bcra\.?\b|\bcarr\.?\b/gi, 'carrera')
    .replace(/\bctra\.?\b|\bcarr\.?\s*nac\.?\b/gi, 'carretera')
    .replace(/\bautop\.?\b|\baut\.?\b/gi, 'autopista')
    .replace(/\burb\.?\b/gi, 'urbanizacion')
    .replace(/\bres\.?\b/gi, 'residencias')
    .replace(/\bsec\.?\b/gi, 'sector')
    .replace(/\besq\.?\b/gi, 'esquina')
    .replace(/\bc\.?\s*c\.?\b/gi, 'centro comercial')
}

function normalizeText(value: string): string {
  return expandAbbreviations(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function phoneticKey(value: string): string {
  return normalizeText(value)
    .replace(/([szc])\1+/g, '$1')
    .replace(/[zs]/g, 's')
    .replace(/v/g, 'b')
    .replace(/ll|y/g, 'y')
    .replace(/h/g, '')
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const lat1 = toRad(a[1])
  const lat2 = toRad(b[1])
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

function scopeFromKm(km: number): Exclude<SearchScope, 'auto'> {
  if (km <= 12) return 'local'
  if (km <= 48) return 'medium'
  return 'national'
}

function detectQueryKind(query: string): PlaceKind {
  if (ROAD_REGEX.test(query) && INTERSECTION_REGEX.test(query)) return 'intersection'
  if (ROAD_REGEX.test(query)) return 'road'
  return 'place'
}

function createTimeoutSignal(parentSignal?: AbortSignal, timeoutMs = 3500): {
  signal: AbortSignal
  cleanup: () => void
} {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()

  if (parentSignal) {
    if (parentSignal.aborted) controller.abort()
    else parentSignal.addEventListener('abort', onAbort, { once: true })
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer)
      parentSignal?.removeEventListener('abort', onAbort)
    }
  }
}

function mergeUnique(items: PlaceSuggestion[], near: [number, number]): PlaceSuggestion[] {
  const seen = new Set<string>()
  const merged: PlaceSuggestion[] = []

  for (const item of items) {
    const lng = Number(item.coords[0])
    const lat = Number(item.coords[1])
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || !isInsideVenezuela(lng, lat)) continue

    const km =
      typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm)
        ? item.distanceKm
        : haversineKm(near, [lng, lat])

    const key = `${phoneticKey(item.label)}|${lng.toFixed(2)},${lat.toFixed(2)}`
    if (seen.has(key)) continue
    seen.add(key)

    merged.push({
      ...item,
      coords: [lng, lat],
      distanceKm: km,
      scope: item.scope || scopeFromKm(km)
    })
  }

  return merged.sort((a, b) => b.score - a.score)
}

function parseEdgePayload(data: unknown): PlaceSuggestion[] {
  let payload = data
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload)
    } catch {
      return []
    }
  }
  if (!payload || typeof payload !== 'object') return []
  const rawResults = (payload as { results?: unknown }).results
  if (!Array.isArray(rawResults)) return []

  return rawResults.filter(
    (item): item is PlaceSuggestion =>
      Boolean(item) &&
      typeof item === 'object' &&
      Array.isArray((item as PlaceSuggestion).coords) &&
      (item as PlaceSuggestion).coords.length === 2 &&
      Number.isFinite(Number((item as PlaceSuggestion).coords[0])) &&
      Number.isFinite(Number((item as PlaceSuggestion).coords[1])) &&
      isInsideVenezuela(
        Number((item as PlaceSuggestion).coords[0]),
        Number((item as PlaceSuggestion).coords[1])
      )
  )
}

async function fetchEdgeStack(params: {
  query: string
  near: [number, number]
  scope: SearchScope
  signal?: AbortSignal
}): Promise<PlaceSuggestion[] | null> {
  if (params.signal?.aborted) return null

  try {
    const { data, error } = await supabase.functions.invoke('geocode-search', {
      body: {
        q: params.query,
        lon: params.near[0],
        lat: params.near[1],
        scope: params.scope
      }
    })

    if (error) return null
    return parseEdgePayload(data)
  } catch {
    return null
  }
}

async function fetchPhotonFallback(params: {
  query: string
  near: [number, number]
  queryKind: PlaceKind
  signal?: AbortSignal
}): Promise<PlaceSuggestion[]> {
  const { query, near, queryKind, signal } = params
  const url =
    `https://photon.komoot.io/api/?limit=8&lang=es` +
    `&lat=${encodeURIComponent(String(near[1]))}&lon=${encodeURIComponent(String(near[0]))}` +
    `&q=${encodeURIComponent(query)}`

  const timed = createTimeoutSignal(signal, 3500)
  try {
    const res = await fetch(url, { signal: timed.signal })
    if (!res.ok) return []

    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] }
        properties?: {
          osm_id?: number
          name?: string
          street?: string
          city?: string
          state?: string
          osm_key?: string
        }
      }>
    }

    return (data.features ?? [])
      .map((feat, idx) => {
        const lng = Number(feat.geometry?.coordinates?.[0])
        const lat = Number(feat.geometry?.coordinates?.[1])
        if (!Number.isFinite(lng) || !Number.isFinite(lat) || !isInsideVenezuela(lng, lat)) {
          return null
        }
        const km = haversineKm(near, [lng, lat])
        const scope = scopeFromKm(km)
        const p = feat.properties
        const primary = p?.name || p?.street || query
        return {
          id: `fb-photon-${p?.osm_id ?? idx}-${scope}`,
          label: [primary, p?.city, p?.state].filter(Boolean).slice(0, 3).join(', '),
          subtitle: `${km.toFixed(1)} km · Photon`,
          coords: [lng, lat] as [number, number],
          source: 'fallback' as const,
          scope,
          kind: p?.osm_key === 'highway' ? ('road' as const) : queryKind,
          distanceKm: km,
          score: 65 + Math.max(0, 25 - Math.min(25, km * 0.8))
        }
      })
      .filter((x): x is PlaceSuggestion => x !== null)
  } catch {
    return []
  } finally {
    timed.cleanup()
  }
}

async function fetchArcgisFallback(params: {
  query: string
  near: [number, number]
  queryKind: PlaceKind
  signal?: AbortSignal
}): Promise<PlaceSuggestion[]> {
  const { query, near, queryKind, signal } = params
  const delta = 0.55
  const bbox = `${near[0] - delta},${near[1] - delta},${near[0] + delta},${near[1] + delta}`
  const url =
    `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates` +
    `?f=json&maxLocations=8&countryCode=VEN&searchExtent=${encodeURIComponent(bbox)}` +
    `&location=${encodeURIComponent(`${near[0]},${near[1]}`)}` +
    `&SingleLine=${encodeURIComponent(query)}`

  const timed = createTimeoutSignal(signal, 3500)
  try {
    const res = await fetch(url, { signal: timed.signal })
    if (!res.ok) return []

    const data = (await res.json()) as {
      candidates?: Array<{
        address?: string
        score?: number
        location?: { x?: number; y?: number }
      }>
    }

    return (data.candidates ?? [])
      .map((c, idx) => {
        const lng = Number(c.location?.x)
        const lat = Number(c.location?.y)
        if (!Number.isFinite(lng) || !Number.isFinite(lat) || !isInsideVenezuela(lng, lat)) {
          return null
        }
        const km = haversineKm(near, [lng, lat])
        const scope = scopeFromKm(km)
        return {
          id: `fb-arcgis-${idx}-${scope}`,
          label: c.address || query,
          subtitle: `${km.toFixed(1)} km · ArcGIS`,
          coords: [lng, lat] as [number, number],
          source: 'fallback' as const,
          scope,
          kind: queryKind,
          distanceKm: km,
          score: 75 + Math.max(0, 25 - Math.min(25, km * 0.8))
        }
      })
      .filter((x): x is PlaceSuggestion => x !== null)
  } catch {
    return []
  } finally {
    timed.cleanup()
  }
}

export async function searchPlaces(
  rawQuery: string,
  nearOrOptions: [number, number] | SearchPlacesOptions = DEFAULT_NEAR,
  signalArg?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const options: SearchPlacesOptions = Array.isArray(nearOrOptions)
    ? { near: nearOrOptions, scope: 'auto', signal: signalArg }
    : nearOrOptions

  const near = options.near ?? DEFAULT_NEAR
  const scopeFilter = options.scope ?? 'auto'
  const signal = options.signal

  const trimmed = rawQuery.trim()
  const norm = normalizeText(trimmed)
  if (norm.length < 2 || signal?.aborted) return []

  const cacheKey = `stack:${scopeFilter}:${phoneticKey(trimmed)}|${near[0].toFixed(2)},${near[1].toFixed(2)}`
  const cached = SESSION_CACHE.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.items

  const expanded = expandAbbreviations(trimmed)
  const queryKind = detectQueryKind(trimmed)

  const edgeResults = await fetchEdgeStack({
    query: expanded,
    near,
    scope: 'auto',
    signal
  })

  let results = edgeResults ?? []

  if (results.length === 0 && !signal?.aborted) {
    const [photonRows, arcgisRows] = await Promise.all([
      fetchPhotonFallback({ query: expanded, near, queryKind, signal }),
      fetchArcgisFallback({ query: expanded, near, queryKind, signal })
    ])
    results = [...photonRows, ...arcgisRows]
  }

  const merged = mergeUnique(results, near)
  const filtered =
    scopeFilter === 'auto' ? merged : merged.filter((item) => item.scope === scopeFilter)

  const finalList = (filtered.length > 0 ? filtered : merged).slice(0, 12)
  if (finalList.length > 0) {
    SESSION_CACHE.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      items: finalList
    })
  }
  return finalList
}

export function buildConfirmPrompt(
  query: string,
  results: PlaceSuggestion[]
): CandidatePrompt | null {
  const top = results[0]
  if (!top) return null
  const qPhon = phoneticKey(query)
  const labelPhon = phoneticKey(top.label)
  const isFuzzyMatch = qPhon.length >= 3 && !labelPhon.includes(qPhon)

  return {
    isConfirmPrompt: top.source === 'catalog' || isFuzzyMatch,
    title: `¿Es esta ubicación? ${top.label}`,
    place: top
  }
}

export async function confirmPlaceSelection(
  place: PlaceSuggestion,
  rawQuery?: string
): Promise<void> {
  SESSION_CACHE.clear()
  await supabase.rpc('confirm_place_catalog', {
    p_id: place.catalogId ?? null,
    p_label: place.label,
    p_subtitle: place.subtitle ?? 'Confirmado por pasajero',
    p_lng: place.coords[0],
    p_lat: place.coords[1],
    p_kind: place.kind,
    p_scope: place.scope,
    p_query_alias: rawQuery ?? null
  })
}