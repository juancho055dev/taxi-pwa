<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { X, CheckCircle2, Star } from 'lucide-vue-next'

const router = useRouter()

const trip = {
  totalUsd: 4.5,
  paymentMethod: 'Pago Móvil',
  origin: 'Av. Bermúdez, Torre Los Teques',
  destination: 'C.C. La Cascada, Los Teques',
  durationMin: 12,
  distanceKm: 4.2,
  coupon: 'RUMBBO25',
  driverName: 'Carlos Mendoza',
  driverCar: 'Toyota Yaris Blanco',
  driverPlate: 'AB482CD',
  driverRating: 4.95
}

const rating = ref(5)
const hoverRating = ref(0)
const selectedTip = ref(1)
const reviewText = ref('')
const submitted = ref(false)

const tags = [
  'Vehículo limpio',
  'Conducción segura',
  'Buena ruta',
  'Muy amable',
  'Puntual'
]

const selectedTags = ref<string[]>(['Vehículo limpio', 'Conducción segura'])

const tips = [
  { label: 'Sin propina', value: 0 },
  { label: '$1.00', value: 1 },
  { label: '$2.00', value: 2 },
  { label: '$5.00', value: 5 }
]

const ratingLabel = computed(() => {
  const map: Record<number, string> = {
    1: 'Necesita mejorar (1/5)',
    2: 'Regular (2/5)',
    3: 'Buen servicio (3/5)',
    4: 'Muy buen servicio (4/5)',
    5: 'Excelente servicio (5/5)'
  }
  return map[rating.value] || ''
})

const toggleTag = (tag: string) => {
  if (selectedTags.value.includes(tag)) {
    selectedTags.value = selectedTags.value.filter((t) => t !== tag)
  } else {
    selectedTags.value.push(tag)
  }
}

const submitRating = () => {
  submitted.value = true
  window.setTimeout(() => {
    router.push('/')
  }, 1400)
}
</script>

<template>
  <div class="min-h-screen bg-rumbbo-surface px-4 pt-4 pb-8 flex flex-col justify-between">
    <div class="space-y-4">
      <!-- Top Bar -->
      <div class="flex items-center justify-between">
        <button
          @click="router.push('/')"
          class="w-10 h-10 rounded-full bg-white border border-rumbbo-border flex items-center justify-center text-rumbbo-ink active:scale-95 transition"
          aria-label="Cerrar"
        >
          <X class="w-5 h-5" />
        </button>

        <div class="inline-flex items-center gap-1.5 bg-rumbbo-mint text-emerald-950 text-xs font-extrabold px-3.5 py-1.5 rounded-full">
          <CheckCircle2 class="w-3.5 h-3.5" />
          Viaje completado
        </div>

        <img src="/rumbbo-icon.png" alt="Rumbbo" class="w-9 h-9 rounded-xl shadow-sm object-cover" />
      </div>

      <!-- Tarjeta Resumen de Pago -->
      <div class="bg-white rounded-3xl border border-rumbbo-border p-5 text-center shadow-xs">
        <p class="text-xs font-semibold text-rumbbo-muted">
          Total pagado · {{ trip.paymentMethod }}
        </p>
        <p class="text-4xl font-extrabold text-rumbbo-ink my-1.5">
          ${{ trip.totalUsd.toFixed(2) }}
        </p>
        <p class="text-xs text-rumbbo-muted font-medium">
          {{ trip.origin }} <span class="text-rumbbo-blue font-bold">→</span> {{ trip.destination }}
        </p>
        <div class="flex items-center justify-center gap-2.5 mt-2.5">
          <span class="text-xs text-rumbbo-muted font-medium">
            {{ trip.durationMin }} min · {{ trip.distanceKm }} km
          </span>
          <span class="text-[11px] font-extrabold text-rumbbo-blue bg-rumbbo-surface border border-rumbbo-border px-2.5 py-0.5 rounded-full">
            {{ trip.coupon }}
          </span>
        </div>
      </div>

      <!-- Tarjeta Calificación -->
      <div class="bg-white rounded-3xl border border-rumbbo-border p-5 shadow-xs">
        <div class="flex items-center gap-3 mb-4">
          <div class="relative shrink-0">
            <div class="w-12 h-12 rounded-full bg-rumbbo-blue text-white font-extrabold flex items-center justify-center">
              CM
            </div>
            <span class="absolute -bottom-1 -right-1 bg-white text-rumbbo-ink text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shadow flex items-center gap-0.5">
              {{ trip.driverRating }}
              <Star class="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
            </span>
          </div>

          <div class="min-w-0">
            <h2 class="text-base font-extrabold text-rumbbo-ink truncate">
              ¿Cómo estuvo tu viaje con {{ trip.driverName.split(' ')[0] }}?
            </h2>
            <p class="text-xs text-rumbbo-muted flex items-center gap-1.5 mt-0.5">
              <span>{{ trip.driverCar }}</span>
              <span class="bg-rumbbo-surface text-rumbbo-ink font-bold px-2 py-0.5 rounded-md text-[10px]">
                {{ trip.driverPlate }}
              </span>
            </p>
          </div>
        </div>

        <!-- Estrellas -->
        <div class="flex items-center justify-center gap-2 my-3">
          <button
            v-for="star in 5"
            :key="star"
            @mouseenter="hoverRating = star"
            @mouseleave="hoverRating = 0"
            @click="rating = star"
            class="transition transform active:scale-90"
            :aria-label="`Calificar con ${star} estrellas`"
          >
            <Star
              class="w-9 h-9 transition"
              :class="
                star <= (hoverRating || rating)
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-slate-200'
              "
            />
          </button>
        </div>

        <p class="text-center text-xs font-bold text-rumbbo-blue mb-4">
          {{ ratingLabel }}
        </p>

        <!-- Etiquetas -->
        <div class="flex flex-wrap items-center justify-center gap-2">
          <button
            v-for="tag in tags"
            :key="tag"
            @click="toggleTag(tag)"
            class="text-xs font-bold px-3.5 py-1.5 rounded-full border transition"
            :class="
              selectedTags.includes(tag)
                ? 'bg-rumbbo-blue border-rumbbo-blue text-white'
                : 'bg-rumbbo-surface border-rumbbo-border text-rumbbo-ink hover:bg-blue-50'
            "
          >
            {{ tag }}
          </button>
        </div>
      </div>

      <!-- Tarjeta Propina -->
      <div class="bg-white rounded-3xl border border-rumbbo-border p-5 shadow-xs">
        <div class="flex items-start justify-between gap-2 mb-3">
          <h3 class="text-sm font-extrabold text-rumbbo-ink">
            ¿Agregar propina para {{ trip.driverName.split(' ')[0] }}?
          </h3>
          <span class="text-[11px] font-medium text-rumbbo-muted text-right shrink-0">
            100% para el chofer
          </span>
        </div>

        <div class="grid grid-cols-4 gap-2">
          <button
            v-for="tip in tips"
            :key="tip.value"
            @click="selectedTip = tip.value"
            class="py-2.5 px-1 rounded-2xl text-xs font-extrabold border transition"
            :class="
              selectedTip === tip.value
                ? 'bg-rumbbo-blue border-rumbbo-blue text-white'
                : 'bg-rumbbo-surface border-rumbbo-border text-rumbbo-ink hover:bg-blue-50'
            "
          >
            {{ tip.label }}
          </button>
        </div>
      </div>

      <!-- Reseña opcional -->
      <div>
        <label class="block text-xs font-bold text-rumbbo-ink mb-1.5 px-1">
          Reseña (opcional)
        </label>
        <textarea
          v-model="reviewText"
          rows="2"
          placeholder="Cuéntanos qué tal estuvo el traslado o la atención..."
          class="w-full px-4 py-3 rounded-2xl bg-white border border-rumbbo-border text-sm outline-none focus:border-rumbbo-blue resize-none"
        ></textarea>
      </div>
    </div>

    <!-- CTA -->
    <button
      @click="submitRating"
      class="w-full mt-5 bg-rumbbo-blue hover:bg-rumbbo-blue-hover text-white font-bold py-4 rounded-2xl shadow-lg shadow-blue-900/20 active:scale-[0.99] transition"
    >
      <span v-if="submitted">¡Gracias por viajar con Rumbbo!</span>
      <span v-else>
        Enviar calificación{{ selectedTip > 0 ? ` · Propina $${selectedTip.toFixed(2)}` : '' }}
      </span>
    </button>
  </div>
</template>
