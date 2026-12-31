import { onUnmounted, ref } from 'vue'
import * as turf from '@turf/turf'
import { supabase } from '../lib/supabase'
import { LOS_TEQUES_CENTER } from '../services/mapService'

export type GpsPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported'

export interface GpsPoint {
  lng: number
  lat: number
  heading: number
  accuracy: number
  speed: number | null
  timestamp: number
}

interface UseRealtimeGpsOptions {
  role: 'passenger' | 'driver'
  driverId?: string
  /** En modo conductor, cada cuánto se empuja ubicación a Supabase (ms) */
  pushIntervalMs?: number
  /** Ignora lecturas con peor precisión que este valor en metros */
  maxAccuracyMeters?: number
  /** Distancia mínima para considerar que hubo movimiento real */
  minMoveMeters?: number
  onPoint?: (point: GpsPoint) => void
}

export function useRealtimeGps(options: UseRealtimeGpsOptions) {
  const {
    role,
    driverId,
    pushIntervalMs = 2500,
    maxAccuracyMeters = 80,
    minMoveMeters = 4,
    onPoint
  } = options

  const currentPoint = ref<GpsPoint>({
    lng: LOS_TEQUES_CENTER[0],
    lat: LOS_TEQUES_CENTER[1],
    heading: 0,
    accuracy: 999,
    speed: null,
    timestamp: Date.now()
  })

  const permissionState = ref<GpsPermissionState>('prompt')
  const manualOverride = ref(false)
  const isTracking = ref(false)
  const isLocating = ref(false)
  const gpsError = ref<string | null>(null)
  const wakeLockActive = ref(false)

  let watchId: number | null = null
  let lastPushedAt = 0
  let wakeLock: WakeLockSentinel | null = null

  const refreshPermissionState = async (): Promise<GpsPermissionState> => {
    if (!('geolocation' in navigator)) {
      permissionState.value = 'unsupported'
      return 'unsupported'
    }

    if ('permissions' in navigator && navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({ name: 'geolocation' })
        permissionState.value = status.state as GpsPermissionState
        status.onchange = () => {
          permissionState.value = status.state as GpsPermissionState
        }
        return permissionState.value
      } catch {
        // Algunos navegadores/WebViews no soportan query('geolocation')
      }
    }

    return permissionState.value
  }

  const requestWakeLock = async () => {
    if (role !== 'driver' || !('wakeLock' in navigator)) return
    try {
      wakeLock = await navigator.wakeLock.request('screen')
      wakeLockActive.value = true
      wakeLock.addEventListener('release', () => {
        wakeLockActive.value = false
      })
    } catch {
      wakeLockActive.value = false
    }
  }

  const releaseWakeLock = async () => {
    try {
      await wakeLock?.release()
    } catch {
      // Ignorar si ya fue liberado
    }
    wakeLock = null
    wakeLockActive.value = false
  }

  const pushDriverLocation = async (point: GpsPoint, isOnline = true) => {
    if (role !== 'driver' || !driverId) return
    const now = Date.now()
    if (now - lastPushedAt < pushIntervalMs) return
    lastPushedAt = now

    const { error } = await supabase.rpc('upsert_driver_location', {
      p_driver_id: driverId,
      p_lat: point.lat,
      p_lng: point.lng,
      p_heading: point.heading,
      p_is_online: isOnline
    })

    if (error) {
      console.warn('Error enviando GPS del conductor:', error.message)
    }
  }

  const handleVisibilityChange = () => {
    if (role === 'driver' && isTracking.value && document.visibilityState === 'visible') {
      void requestWakeLock()
    }
  }

  /** Dispara explícitamente el prompt nativo de ubicación del navegador */
  const requestPermission = async (): Promise<boolean> => {
    const state = await refreshPermissionState()
    if (state === 'unsupported') {
      gpsError.value = 'Este navegador no soporta GPS.'
      return false
    }

    return new Promise<boolean>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          permissionState.value = 'granted'
          gpsError.value = null

          const nextPoint: GpsPoint = {
            lng: pos.coords.longitude,
            lat: pos.coords.latitude,
            heading: pos.coords.heading ?? 0,
            accuracy: pos.coords.accuracy,
            speed: pos.coords.speed,
            timestamp: pos.timestamp
          }

          if (!(role === 'passenger' && manualOverride.value)) {
            currentPoint.value = nextPoint
            onPoint?.(nextPoint)
          }

          if (role === 'driver') {
            void pushDriverLocation(nextPoint, true)
          }

          resolve(true)
        },
        (err) => {
          permissionState.value = err.code === 1 ? 'denied' : 'prompt'
          gpsError.value =
            err.code === 1
              ? 'Permiso de GPS denegado. Actívalo en el candado del navegador.'
              : 'Señal GPS no disponible; usando Los Teques.'
          resolve(false)
        },
        {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 0
        }
      )
    })
  }

  /** Fuerza una lectura GPS fresca en cada clic del botón y vuelve a modo vivo */
  const forceRefresh = async (): Promise<boolean> => {
    manualOverride.value = false
    isLocating.value = true

    if (!('geolocation' in navigator)) {
      permissionState.value = 'unsupported'
      gpsError.value = 'Este navegador no soporta GPS.'
      isLocating.value = false
      return false
    }

    return new Promise<boolean>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          permissionState.value = 'granted'
          gpsError.value = null

          const nextPoint: GpsPoint = {
            lng: pos.coords.longitude,
            lat: pos.coords.latitude,
            heading: pos.coords.heading ?? currentPoint.value.heading,
            accuracy: pos.coords.accuracy,
            speed: pos.coords.speed,
            timestamp: Date.now()
          }

          currentPoint.value = nextPoint
          onPoint?.(nextPoint)

          if (role === 'driver') {
            void pushDriverLocation(nextPoint, true)
          }

          isLocating.value = false
          resolve(true)
        },
        (err) => {
          permissionState.value = err.code === 1 ? 'denied' : 'prompt'
          gpsError.value =
            err.code === 1
              ? 'Permiso de GPS denegado. Actívalo en el candado.'
              : 'Sin señal GPS fresca; usando Los Teques.'

          // Dispara callback con el punto actual para refrescar pin/ruta y dar feedback
          onPoint?.({ ...currentPoint.value, timestamp: Date.now() })
          isLocating.value = false
          resolve(false)
        },
        {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 0
        }
      )
    })
  }

  const start = async () => {
    if (!('geolocation' in navigator)) {
      permissionState.value = 'unsupported'
      gpsError.value = 'Este dispositivo no soporta GPS.'
      return
    }

    if (watchId !== null) return
    gpsError.value = null
    isTracking.value = true

    if (role === 'driver') {
      await requestWakeLock()
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    // Solicita permiso explícito al entrar para que el navegador muestre el prompt
    await requestPermission()

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        permissionState.value = 'granted'
        gpsError.value = null

        const { latitude, longitude, heading, accuracy, speed } = pos.coords
        if (accuracy > maxAccuracyMeters) return

        const prev = currentPoint.value
        const distMeters = turf.distance(
          turf.point([prev.lng, prev.lat]),
          turf.point([longitude, latitude]),
          { units: 'meters' }
        )

        const computedHeading =
          heading !== null && !Number.isNaN(heading)
            ? heading
            : distMeters > minMoveMeters
              ? turf.bearing(turf.point([prev.lng, prev.lat]), turf.point([longitude, latitude]))
              : prev.heading

        if (role === 'passenger' && manualOverride.value) {
          currentPoint.value = {
            ...prev,
            accuracy,
            timestamp: pos.timestamp
          }
          return
        }

        if (distMeters < minMoveMeters && prev.accuracy < 900) {
          return
        }

        const nextPoint: GpsPoint = {
          lng: longitude,
          lat: latitude,
          heading: computedHeading,
          accuracy,
          speed,
          timestamp: pos.timestamp
        }

        currentPoint.value = nextPoint
        onPoint?.(nextPoint)

        if (role === 'driver') {
          void pushDriverLocation(nextPoint, true)
        }
      },
      (err) => {
        permissionState.value = err.code === 1 ? 'denied' : 'prompt'
        gpsError.value =
          err.code === 1
            ? 'Permiso de ubicación denegado.'
            : 'Señal GPS débil en este momento.'
      },
      {
        enableHighAccuracy: true,
        maximumAge: role === 'driver' ? 1000 : 4000,
        timeout: 10000
      }
    )
  }

  /** Permite al pasajero fijar o arrastrar su recogida exacta en el mapa */
  const setManualPickup = (lng: number, lat: number) => {
    manualOverride.value = true
    const nextPoint: GpsPoint = {
      ...currentPoint.value,
      lng,
      lat,
      accuracy: 5,
      timestamp: Date.now()
    }
    currentPoint.value = nextPoint
    onPoint?.(nextPoint)
  }

  /** Devuelve el pasajero al seguimiento automático del GPS */
  const useLiveGps = () => {
    manualOverride.value = false
  }

  const stop = async (markOffline = false) => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId)
      watchId = null
    }
    isTracking.value = false
    document.removeEventListener('visibilitychange', handleVisibilityChange)

    if (role === 'driver' && markOffline && driverId) {
      await pushDriverLocation(currentPoint.value, false)
    }
    await releaseWakeLock()
  }

  onUnmounted(() => {
    void stop(false)
  })

  return {
    currentPoint,
    permissionState,
    manualOverride,
    isTracking,
    isLocating,
    wakeLockActive,
    gpsError,
    refreshPermissionState,
    requestPermission,
    forceRefresh,
    start,
    stop,
    setManualPickup,
    useLiveGps
  }
}