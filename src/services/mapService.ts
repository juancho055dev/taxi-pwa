import * as maplibregl from 'maplibre-gl'
import * as turf from '@turf/turf'

export const LOS_TEQUES_CENTER: [number, number] = [-67.001, 10.339]

export interface RouteResult {
  distanceKm: number
  durationMin: number
  geometry: GeoJSON.LineString
  source: 'osrm' | 'fallback'
}

export interface DriverLocationPoint {
  driver_id: string
  lng: number
  lat: number
  heading?: number
}

const driverMarkers = new Map<string, maplibregl.Marker>()
const driverTargets = new Map<string, DriverLocationPoint>()
let userMarker: maplibregl.Marker | null = null
let pickupEndpointMarker: maplibregl.Marker | null = null
let dropoffEndpointMarker: maplibregl.Marker | null = null
let animFrameId: number | null = null

export function createMap(container: HTMLElement): maplibregl.Map {
  return new maplibregl.Map({
    container,
    style: {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          attribution: '© OpenStreetMap'
        }
      },
      layers: [
        {
          id: 'osm-tiles',
          type: 'raster',
          source: 'osm',
          minzoom: 0,
          maxzoom: 19
        }
      ]
    },
    center: LOS_TEQUES_CENTER,
    zoom: 14.5
  })
}

export function setUserLocationMarker(
  map: maplibregl.Map,
  coords: [number, number],
  label = 'Mi ubicación'
): void {
  if (!userMarker) {
    const el = document.createElement('div')
    el.className = 'rumbbo-user-dot'
    el.style.width = '18px'
    el.style.height = '18px'
    el.style.borderRadius = '9999px'
    el.style.backgroundColor = '#0b28b5'
    el.style.border = '3px solid #ffffff'
    el.style.boxShadow = '0 0 0 6px rgba(11, 40, 181, 0.22)'
    el.title = label

    userMarker = new maplibregl.Marker({ element: el })
      .setLngLat(coords)
      .addTo(map)
  } else {
    userMarker.setLngLat(coords)
  }
}

export function setRouteEndpoints(
  map: maplibregl.Map,
  origin: [number, number],
  dest: [number, number]
): void {
  if (!pickupEndpointMarker) {
    const el = document.createElement('div')
    el.style.width = '12px'
    el.style.height = '12px'
    el.style.borderRadius = '9999px'
    el.style.backgroundColor = '#0b28b5'
    el.style.border = '2px solid #fff'
    pickupEndpointMarker = new maplibregl.Marker({ element: el }).setLngLat(origin).addTo(map)
  } else {
    pickupEndpointMarker.setLngLat(origin)
  }

  if (!dropoffEndpointMarker) {
    const el = document.createElement('div')
    el.style.width = '14px'
    el.style.height = '14px'
    el.style.borderRadius = '9999px'
    el.style.backgroundColor = '#0f172a'
    el.style.border = '3px solid #ffffff'
    dropoffEndpointMarker = new maplibregl.Marker({ element: el }).setLngLat(dest).addTo(map)
  } else {
    dropoffEndpointMarker.setLngLat(dest)
  }
}

export function setRouteLayer(
  map: maplibregl.Map,
  sourceId: string,
  layerId: string,
  geometry: GeoJSON.LineString
): void {
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry }]
  }

  const existingSource = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined
  if (existingSource) {
    existingSource.setData(data)
    return
  }

  map.addSource(sourceId, { type: 'geojson', data })
  map.addLayer({
    id: layerId,
    type: 'line',
    source: sourceId,
    layout: {
      'line-join': 'round',
      'line-cap': 'round'
    },
    paint: {
      'line-color': '#0b28b5',
      'line-width': 5,
      'line-opacity': 0.88
    }
  })
}

export function initDriversLayer(_map: maplibregl.Map): void {
  // Marcadores gestionados de forma fluida por driverMarkers
}

export function updateDriverTarget(map: maplibregl.Map, point: DriverLocationPoint): void {
  driverTargets.set(point.driver_id, point)

  let marker = driverMarkers.get(point.driver_id)
  if (!marker) {
    const el = document.createElement('div')
    el.style.width = '14px'
    el.style.height = '14px'
    el.style.borderRadius = '9999px'
    el.style.backgroundColor = '#10b981'
    el.style.border = '2px solid #ffffff'
    el.style.boxShadow = '0 2px 6px rgba(0,0,0,0.25)'

    marker = new maplibregl.Marker({ element: el })
      .setLngLat([point.lng, point.lat])
      .addTo(map)
    driverMarkers.set(point.driver_id, marker)
  }

  if (animFrameId === null) {
    startAnimationLoop()
  }
}

function startAnimationLoop(): void {
  const tick = () => {
    driverTargets.forEach((target, id) => {
      const marker = driverMarkers.get(id)
      if (!marker) return
      const current = marker.getLngLat()
      const nextLng = current.lng + (target.lng - current.lng) * 0.25
      const nextLat = current.lat + (target.lat - current.lat) * 0.25
      marker.setLngLat([nextLng, nextLat])
    })
    animFrameId = requestAnimationFrame(tick)
  }
  animFrameId = requestAnimationFrame(tick)
}

export function stopAnimationLoop(): void {
  if (animFrameId !== null) {
    cancelAnimationFrame(animFrameId)
    animFrameId = null
  }
  driverMarkers.forEach((m) => m.remove())
  driverMarkers.clear()
  driverTargets.clear()
  userMarker?.remove()
  userMarker = null
  pickupEndpointMarker?.remove()
  pickupEndpointMarker = null
  dropoffEndpointMarker?.remove()
  dropoffEndpointMarker = null
}

function buildFallbackRoute(origin: [number, number], dest: [number, number]): RouteResult {
  const straightKm = turf.distance(turf.point(origin), turf.point(dest), { units: 'kilometers' })
  const distanceKm = Math.max(0.8, Math.round(straightKm * 1.25 * 10) / 10)
  const avgSpeedKmh = distanceKm > 35 ? 65 : 32
  const durationMin = Math.max(4, Math.round((distanceKm / avgSpeedKmh) * 60))

  return {
    distanceKm,
    durationMin,
    source: 'fallback',
    geometry: {
      type: 'LineString',
      coordinates: [origin, dest]
    }
  }
}

export async function getRoute(
  origin: [number, number],
  dest: [number, number]
): Promise<RouteResult> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin[0]},${origin[1]};${dest[0]},${dest[1]}?overview=full&geometries=geojson`
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 5000)

    const res = await fetch(url, { signal: controller.signal })
    window.clearTimeout(timeout)

    if (!res.ok) return buildFallbackRoute(origin, dest)

    const data = (await res.json()) as {
      routes?: Array<{
        distance: number
        duration: number
        geometry: GeoJSON.LineString
      }>
    }

    const first = data.routes?.[0]
    if (!first?.geometry) return buildFallbackRoute(origin, dest)

    return {
      distanceKm: Math.round((first.distance / 1000) * 10) / 10,
      durationMin: Math.max(1, Math.round(first.duration / 60)),
      geometry: first.geometry,
      source: 'osrm'
    }
  } catch {
    return buildFallbackRoute(origin, dest)
  }
}