# Rumbbo — Cotizador y Plataforma de Movilidad

Aplicación web en **Vue 3 + TypeScript + MapLibre GL + Turf.js + Supabase** orientada a rutas locales e interurbanas en Venezuela (con base inicial en Los Teques, Miranda, y cobertura hacia Caracas, Cumbres de Curumo, Valencia y cualquier punto resoluble en mapa).

## Estado actual implementado

- **Buscador de ubicaciones (`src/services/geocodingService.ts`)**
  - Prioriza accesos/presets locales y consulta **Nominatim (OpenStreetMap)** con debounce y cancelación (`AbortController`) para buscar sitios reales (ej. *El Corralito*, *Cumbres de Curumo*, *Caracas*, *Valencia*).
  - Soporta fijar **origen** o **destino** con pin manual directamente sobre el mapa.
- **Mapas y cálculo de rutas (`src/services/mapService.ts`)**
  - Renderizado de mapa con MapLibre GL, marcadores de usuario, endpoints de ruta y animación fluida de conductores.
  - Cálculo automático de distancia (`km`) y tiempo (`min`) vía **OSRM**, con respaldo automático en **Turf.js** (`1.25x` vial) para no dejar cotizaciones en cero.
  - Encuadre automático de la ruta completa (`fitBounds`) al seleccionar destinos cercanos o interurbanos.
- **Motor tarifario controlado por Admin (`src/services/pricingService.ts`)**
  - **Sin controles de edición de tarifa en la vista del pasajero.**
  - Arranque en **Tier 1 (`$0.70/km`)** como base más baja para **Rumbbo Go**, con escalado por categoría (**Go**, **Plus**, **Max**).
  - Soporta modo `manual` o `auto` (por volumen diario), reglas de alto tráfico y factor interurbano (`intercityFactor`, por defecto `1.15x` en rutas `> 35 km`).
  - Lee la configuración desde `localStorage` (`rumbbo_admin_tariff_config`) y escucha cambios entre pestañas/ventanas (`storage`).
- **Flujo del pasajero (`src/views/PassengerView.vue`)**
  - Atajos diarios por frecuencia de uso (`rumbbo_daily_shortcuts`).
  - Validación de cupones promocionales (`src/services/promoService.ts`).
  - Guarda el borrador del viaje en `sessionStorage` (`rumbbo_ride_draft`) antes de navegar a `/ride-active`.

## Estructura clave

```text
src/
├── components/
│   └── CarVector.vue
├── composables/
│   └── useRealtimeGps.ts
├── lib/
│   └── supabase.ts
├── services/
│   ├── geocodingService.ts
│   ├── mapService.ts
│   ├── pricingService.ts
│   └── promoService.ts
└── views/
    └── PassengerView.vue







Rumbbo — Semilla Inicial y Geocodificación Híbrida (Estilo Waze, $0)

Esta guía explica cómo funciona el Camino 1 (Semilla inicial) para que el buscador de Rumbbo nazca útil desde el día 1 en Venezuela, sin depender de APIs pagas ni dejar que el aprendizaje automático llene el mapa de basura.

1. ¿Por qué empezar con una semilla inicial?

Un sistema de geocodificación híbrido tiene dos etapas:

Arranque en frío (Semilla): si places_local está vacía, el usuario escribe un barrio, entrada de sector, abasto o redoma y la app no encuentra nada local. Tiene que caer en Geoapify (que rara vez conoce referencias criollas) o en el pin manual.

Aprendizaje orgánico (Curado): una vez que existe una base mínima verificada, las confirmaciones de pin (upsert_place_from_pin) y los viajes (record_ride_and_learn) van sumando usage_count, agregando aliases y proponiendo candidatos (verified = false) que tú apruebas.

2. Arquitectura en el proyecto

src/services/hybridGeocodingService.ts: consulta primero supabase.rpc('search_places_local', ...) y solo usa Geoapify (countrycode:ve) como respaldo cuando faltan resultados.

src/components/PinConfirmSheet.vue: pin fijo al centro estilo Waze, reverse local/Geoapify, nota de referencia (reference_note) y aporte opcional al catálogo vía upsert_place_from_pin.

src/views/PassengerView.vue: integra búsqueda híbrida, filtros de radio/contexto, modal ¿A dónde vas? con no-scrollbar, confirmación por pin y registro del viaje con record_ride_and_learn.

3. Variables de entorno

En tu .env local y en Vercel → Settings → Environment Variables:

VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu_anon_key
VITE_GEOAPIFY_KEY=tu_api_key_opcional


Si VITE_GEOAPIFY_KEY no está configurada, la app sigue operando con places_local y el pin en el mapa.

Si la usas, restringe los dominios permitidos en Geoapify a tu dominio de Vercel y localhost.

4. Orden de despliegue en Supabase

Verifica que exista la tabla public.places_local y la RPC public.search_places_local.

Aplica la función blindada public.upsert_place_from_pin (valida rango aproximado de Venezuela, limpia espacios y deduplica en un radio de <= 85 m).

Inserta la semilla inicial marcada con verified = true.

Revisa permisos/RLS para que los clientes solo puedan consultar y llamar a las RPC permitidas, sin escritura directa abierta sobre places_local.

5. Plantilla SQL de semilla inicial

Adapta los nombres, zonas y coordenadas a tu corredor operativo (por ejemplo, eje Miranda / Barlovento / Altos Mirandinos o la ciudad donde arranques):

-- Ejemplo de inserción idempotente (ajusta columnas si tu tabla usa nombres distintos)
insert into public.places_local (name, zone, aliases, lat, lng, verified, usage_count)
values
  ('Redoma Principal', 'Centro', array['redoma', 'centro'], 10.4880, -66.1000, true, 10),
  ('Hospital / Ambulatorio Central', 'Centro', array['hospital', 'emergencia'], 10.4850, -66.0980, true, 10),
  ('Terminal de Pasajeros', 'Zona Comercial', array['terminal', 'parada'], 10.4910, -66.1040, true, 10),
  ('Centro Comercial Principal', 'Avenida Bolívar', array['cc', 'mall'], 10.4895, -66.1015, true, 10)
on conflict do nothing;


Qué conviene cargar primero en la semilla

Entradas principales de barrios y sectores (no cada casa).

Redomas, distribuidores, pasarelas y puentes.

Clínicas, hospitales, CDI y farmacias 24h.

Terminales, estaciones de metro/ferrocarril y mercados municipales.

Colegios, universidades y centros comerciales de referencia.

6. Mantenimiento y curaduría rápida

Ver candidatos nuevos (verified = false): ordena por usage_count desc para priorizar lo que más pide la gente.

Aprobar por lote: promueve a verified = true solo los puntos con usage_count >= 3 que ya hayas revisado.

Limpiar pruebas: elimina entradas con usage_count = 1 y verified = false que tengan más de 7 días.

Aliases sin ruido: guarda variantes comunes (sin tildes, abreviaturas o referencias cortas) en aliases en vez de crear filas duplicadas.