# Rumbbo — Cotizador y Plataforma de Movilidad

Aplicación web en **Vue 3 + TypeScript + MapLibre GL + Turf.js + Supabase** desplegada en Vercel (`https://rumbbo.vercel.app`), orientada a rutas locales e interurbanas en Venezuela (con base inicial en Los Teques, Miranda, y cobertura hacia Caracas, Cumbres de Curumo, Valencia y cualquier punto resoluble en mapa).

## Estado actual implementado

- **Buscador y geocodificación híbrida (`src/services/geocodingService.ts`, `src/services/hybridGeocodingService.ts`)**
  - Consulta primero `supabase.rpc('search_places_local', ...)` sobre `public.places_local` (semilla verificada `verified = true` + aprendizaje curado) y usa respaldo externo (**Geoapify** `countrycode:ve` o **Nominatim / OpenStreetMap** con debounce y `AbortController`) cuando faltan resultados.
  - Soporta fijar **origen** o **destino** con pin manual estilo Waze (`src/components/PinConfirmSheet.vue`), nota de referencia (`reference_note`) y aporte opcional vía `upsert_place_from_pin`.
- **Mapas y cálculo de rutas (`src/services/mapService.ts`)**
  - Renderizado con MapLibre GL, marcadores de usuario, endpoints de ruta, animación fluida de conductores y `fitBounds` automático.
  - Cálculo de distancia (`km`) y tiempo (`min`) vía **OSRM**, con respaldo en **Turf.js** (`1.25x` vial) para no dejar cotizaciones en cero.
- **Motor tarifario controlado por Admin (`src/services/pricingService.ts`)**
  - Sin controles de edición de tarifa en la vista del pasajero.
  - Arranque en **Tier 1 (`$0.70/km`)** como base para **Rumbbo Go**, con escalado por categoría (**Go**, **Plus**, **Max**), modos `manual` o `auto`, reglas de alto tráfico y factor interurbano (`intercityFactor`, por defecto `1.15x` en rutas `> 35 km`).
  - Lee la configuración desde `localStorage` (`rumbbo_admin_tariff_config`) y escucha cambios entre pestañas (`storage`).
- **Flujo del pasajero (`src/views/PassengerView.vue`)**
  - Atajos diarios (`rumbbo_daily_shortcuts`), cupones (`src/services/promoService.ts`), confirmación por pin, registro de viaje (`record_ride_and_learn`) y borrador en `sessionStorage` (`rumbbo_ride_draft`) hacia `/ride-active`.
- **Autenticación, Roles y Blindaje (`AuthView.vue`, `DriverApplicationView.vue`, `DriverPendingView.vue`, `OpsAdminView.vue`, `roleService.ts`, `router/index.ts`)**
  - `passenger`: rol base al registrarse.
  - `driver`: postulación vía `driver_applications` + sincronización de datos propios en `profiles`; requiere aprobación (`driver_status = 'approved'`) vía RPC `review_driver_profile`.
  - `admin`: único en el sistema (`acf41556-56fa-4298-8e74-4ab3ad0b2b8e` / `juanbello055@gmail.com`), protegido por `profiles_role_check`, índice único parcial `uq_profiles_single_admin` y trigger `trg_guard_profile_role_update`.
  - **Caché de rol en router:** `invalidateProfileRoleCache()` en `src/router/index.ts` + suscripción a `supabase.auth.onAuthStateChange` para evitar rebotes o permisos obsoletos.
  - **Política de errores en UI:** nunca mostrar `error.message` crudo al usuario; mapear a mensajes amigables en helper/vista y registrar el detalle solo en consola.

## Estructura del proyecto (`taxi-pwa`)

```text
src/
├── components/
│   ├── CarVector.vue
│   └── PinConfirmSheet.vue
├── composables/
│   └── useRealtimeGps.ts
├── lib/
│   ├── authClient.ts
│   └── supabase.ts
├── router/
│   └── index.ts
├── services/
│   ├── driverPaymentService.ts
│   ├── geocodingService.ts
│   ├── hybridGeocodingService.ts
│   ├── mapService.ts
│   ├── pricingService.ts
│   ├── promoService.ts
│   └── roleService.ts
├── types/
└── views/
    ├── AuthView.vue
    ├── DriverApplicationView.vue
    ├── DriverEarningsView.vue
    ├── DriverIndicatorsView.vue
    ├── DriverPendingView.vue
    ├── DriverView.vue
    ├── HomeView.vue
    ├── OpsAdminView.vue
    ├── PassengerView.vue
    ├── RideActiveView.vue
    └── RideSummaryView.vue