<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Car, ShieldAlert, Smartphone } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { invalidateProfileRoleCache } from '../router'

const router = useRouter()

const fullName = ref('')
const idNumber = ref('')
const phone = ref('')
const licenseNumber = ref('')
const vehicleBrand = ref('')
const vehicleModel = ref('')
const vehicleYear = ref('2020')
const plate = ref('')
const category = ref<'go' | 'comfort' | 'xl'>('go')

const pmBank = ref('Banesco (0134)')
const pmPhone = ref('')
const pmIdNumber = ref('')
const pmHolder = ref('')

const acceptedDocs = ref(false)
const isSubmitting = ref(false)
const errorMsg = ref<string | null>(null)

const submitApplication = async () => {
  errorMsg.value = null
  if (
    !fullName.value.trim() ||
    !idNumber.value.trim() ||
    !phone.value.trim() ||
    !licenseNumber.value.trim() ||
    !vehicleBrand.value.trim() ||
    !plate.value.trim() ||
    !pmPhone.value.trim()
  ) {
    errorMsg.value = 'Completa tus datos personales, vehículo y Pago Móvil.'
    return
  }
  if (!acceptedDocs.value) {
    errorMsg.value = 'Confirma que tu documentación y vehículo están vigentes.'
    return
  }

  isSubmitting.value = true
  try {
    const { data: auth } = await supabase.auth.getUser()
    const uid = auth.user?.id
    if (!uid) {
      router.push({ path: '/login', query: { redirect: '/driver/onboarding' } })
      return
    }

    const { error: appError } = await supabase.from('driver_applications').upsert(
      {
        user_id: uid,
        full_name: fullName.value.trim(),
        id_number: idNumber.value.trim(),
        phone: phone.value.trim(),
        license_number: licenseNumber.value.trim(),
        vehicle_brand: vehicleBrand.value.trim(),
        vehicle_model: vehicleModel.value.trim(),
        vehicle_year: Number(vehicleYear.value) || 2020,
        plate: plate.value.trim().toUpperCase(),
        category: category.value,
        pm_bank: pmBank.value.trim(),
        pm_phone: pmPhone.value.trim(),
        pm_id_number: (pmIdNumber.value || idNumber.value).trim(),
        pm_holder: (pmHolder.value || fullName.value).trim(),
        status: 'pending_review',
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    )

    if (appError) {
      errorMsg.value = 'No se pudo enviar la postulación.'
      return
    }

    // Queda en verificación (nunca aprueba automáticamente)
    await supabase
      .from('profiles')
      .update({
        role: 'driver_pending',
        driver_status: 'pending_review',
        full_name: fullName.value.trim(),
        phone: phone.value.trim(),
        updated_at: new Date().toISOString()
      })
      .eq('id', uid)

    invalidateProfileRoleCache()
    router.replace('/driver/pending')
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <div class="min-h-dvh bg-slate-50 pb-10">
    <header class="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
      <button @click="router.back()" class="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center">
        <ArrowLeft class="w-4 h-4" />
      </button>
      <div>
        <h1 class="font-display font-bold text-base text-slate-900">Registro de Conductor</h1>
        <p class="text-[11px] text-slate-500">Requisitos para verificación del admin</p>
      </div>
    </header>

    <main class="p-4 space-y-4 max-w-lg mx-auto">
      <div class="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex gap-2.5 text-xs text-amber-950">
        <ShieldAlert class="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <p>
          Al enviar tu solicitud, tu cuenta queda <strong>en verificación</strong> (sin poder hacer carreras ni cobrar) hasta que el administrador apruebe tus datos.
        </p>
      </div>

      <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-3">
        <h2 class="font-display text-sm font-bold text-slate-900">1. Datos personales y licencia</h2>
        <input v-model="fullName" placeholder="Nombre y apellido" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
        <div class="grid grid-cols-2 gap-2">
          <input v-model="idNumber" placeholder="Cédula (V-12345678)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
          <input v-model="phone" placeholder="Teléfono (0412...)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
        </div>
        <input v-model="licenseNumber" placeholder="N° de licencia de conducir vigente" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
      </section>

      <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-3">
        <h2 class="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
          <Car class="w-4 h-4 text-blue-700" />
          2. Vehículo
        </h2>
        <div class="grid grid-cols-2 gap-2">
          <input v-model="vehicleBrand" placeholder="Marca (Ej. Toyota)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
          <input v-model="vehicleModel" placeholder="Modelo (Ej. Corolla)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <input v-model="vehicleYear" type="number" placeholder="Año" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
          <input v-model="plate" placeholder="Placa (Ej. AB123CD)" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono uppercase" />
        </div>
        <select v-model="category" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white">
          <option value="go">Categoría Rumbbo Go</option>
          <option value="comfort">Categoría Rumbbo Comfort</option>
          <option value="xl">Categoría Rumbbo XL</option>
        </select>
      </section>

      <section class="bg-white rounded-3xl border border-slate-200 p-4 space-y-3">
        <h2 class="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
          <Smartphone class="w-4 h-4 text-blue-700" />
          3. Pago Móvil para cobros
        </h2>
        <input v-model="pmBank" placeholder="Banco (Ej. Banesco 0134)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
        <div class="grid grid-cols-2 gap-2">
          <input v-model="pmPhone" placeholder="Teléfono Pago Móvil" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
          <input v-model="pmIdNumber" placeholder="CI/RIF titular" class="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono" />
        </div>
        <input v-model="pmHolder" placeholder="Titular de la cuenta" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm" />
      </section>

      <label class="flex items-start gap-2.5 text-xs text-slate-600 px-1">
        <input v-model="acceptedDocs" type="checkbox" class="mt-0.5 rounded border-slate-300" />
        <span>Declaro que cuento con RC vigente, licencia al día y vehículo operativo para prestar servicio.</span>
      </label>

      <p v-if="errorMsg" class="text-xs font-semibold text-rose-600">{{ errorMsg }}</p>

      <button
        type="button"
        :disabled="isSubmitting"
        @click="submitApplication"
        class="w-full py-3.5 rounded-2xl bg-blue-700 text-white font-display font-bold text-sm disabled:opacity-60"
      >
        {{ isSubmitting ? 'Enviando solicitud...' : 'Enviar para verificación' }}
      </button>
    </main>
  </div>
</template>