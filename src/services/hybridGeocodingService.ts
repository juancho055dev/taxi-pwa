import { supabase } from '../lib/supabase'

export interface HybridPlace {
  id: string
  name: string
  zone?: string | null
  lat: number
  lng: number
  source: 'local' | 'geoapify'
  verified?: boolean
  vehicleAccess?: string
  distanceKm?: number
}

const GEOAPIFY_KEY = import.meta.env.VITE_GEOAPIFY_KEY as string | undefined
let debounceTimer: number | null = null

export async function searchPlacesHybrid(
  query: string,
  near: [number, number], // [lng, lat]
  signal?: AbortSignal
): Promise<HybridPlace[]> {
  const q = query.trim()
  if (q.length < 2) return []

  const [lng, lat] = near
  const results: HybridPlace[] = []

  // 1) Capa propia en Supabase
  const { data: localRows } = await supabase.rpc('search_places_local', {
    query_text: q,
    ref_lng: lng,
    ref_lat: lat,
    max_results: 6
  })

  if (Array.isArray(localRows)) {
    for (const r of localRows) {
      results.push({
        id: `local-${r.id}`,
        name: r.name,
        zone: r.zone,
        lat: Number(r.lat),
        lng: Number(r.lng),
        source: 'local',
        verified: Boolean(r.verified),
        vehicleAccess: r.vehicle_access,
        distanceKm: Number(r.dist_km)
      })
    }
  }

  // 2) Respaldo Geoapify solo si faltan resultados locales
  if (results.length < 4 && GEOAPIFY_KEY && !signal?.aborted) {
    const url =
      `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(q)}` +
      `&filter=countrycode:ve&bias=proximity:${lng},${lat}&limit=5&lang=es&apiKey=${GEOAPIFY_KEY}`

    try {
      const res = await fetch(url, { signal })
      if (res.ok) {
        const json = await res.json()
        for (const f of json.features ?? []) {
          const p = f.properties ?? {}
          const fLng = Number(p.lon)
          const fLat = Number(p.lat)
          if (!Number.isFinite(fLng) || !Number.isFinite(fLat)) continue

          results.push({
            id: `geo-${p.place_id ?? `${fLng},${fLat}`}`,
            name: p.address_line1 || p.name || q,
            zone: p.suburb || p.city || p.state || 'Venezuela',
            lat: fLat,
            lng: fLng,
            source: 'geoapify'
          })
        }
      }
    } catch {
      // Si falla o se aborta, conserva lo local
    }
  }

  return results
}

export function searchPlacesDebounced(
  query: string,
  near: [number, number],
  onResults: (rows: HybridPlace[]) => void,
  waitMs = 350
) {
  if (debounceTimer !== null) window.clearTimeout(debounceTimer)
  const controller = new AbortController()

  debounceTimer = window.setTimeout(async () => {
    const rows = await searchPlacesHybrid(query, near, controller.signal)
    onResults(rows)
  }, waitMs)

  return () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    controller.abort()
  }
}