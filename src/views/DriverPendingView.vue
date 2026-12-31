<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Clock, ShieldX, LogOut } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { getMyProfileRole, type DriverStatus } from '../services/roleService'
import { invalidateProfileRoleCache } from '../router'

const router = useRouter()
const status = ref<DriverStatus>('pending_review')

onMounted(async () => {
  const profile = await getMyProfileRole()
  if (!profile) return
  if (profile.role === 'driver' && profile.driver_status === 'approved') {
    router.replace('/driver')
    return
  }
  status.value = profile.driver_status
})

const signOut = async () => {
  await supabase.auth.signOut()
  invalidateProfileRoleCache()
  router.replace('/login')
}
</script>

<template>
  <div class="min-h-dvh bg-slate-100 flex items-center justify-center p-4">
    <div class="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 text-center space-y-4 shadow-sm">
      <div
        class="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
        :class="status === 'suspended' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'"
      >
        <ShieldX v-if="status === 'suspended'" class="w-7 h-7" />
        <Clock v-else class="w-7 h-7" />
      </div>

      <h1 class="font-display text-xl font-extrabold text-slate-900">
        {{ status === 'suspended' ? 'Cuenta suspendida' : 'Cuenta en verificación' }}
      </h1>

      <p class="text-xs text-slate-600 leading-relaxed">
        {{
          status === 'suspended'
            ? 'Tu acceso como conductor está suspendido y no puedes realizar carreras. Contacta a soporte o al administrador de Rumbbo.'
            : 'Tu postulación está en revisión por el equipo de Rumbbo. Mientras se verifica, no puedes ver carreras ni activar cobros.'
        }}
      </p>

      <button
        type="button"
        @click="signOut"
        class="w-full py-3 rounded-2xl border border-slate-300 text-slate-700 font-bold text-sm inline-flex items-center justify-center gap-2"
      >
        <LogOut class="w-4 h-4" />
        Cerrar sesión
      </button>
    </div>
  </div>
</template><script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Clock, ShieldX, LogOut } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { getMyProfileRole, type DriverStatus } from '../services/roleService'
import { invalidateProfileRoleCache } from '../router'

const router = useRouter()
const status = ref<DriverStatus>('pending_review')

onMounted(async () => {
  const profile = await getMyProfileRole()
  if (!profile) return
  if (profile.role === 'driver' && profile.driver_status === 'approved') {
    router.replace('/driver')
    return
  }
  status.value = profile.driver_status
})

const signOut = async () => {
  await supabase.auth.signOut()
  invalidateProfileRoleCache()
  router.replace('/login')
}
</script>

<template>
  <div class="min-h-dvh bg-slate-100 flex items-center justify-center p-4">
    <div class="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-6 text-center space-y-4 shadow-sm">
      <div
        class="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center"
        :class="status === 'suspended' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'"
      >
        <ShieldX v-if="status === 'suspended'" class="w-7 h-7" />
        <Clock v-else class="w-7 h-7" />
      </div>

      <h1 class="font-display text-xl font-extrabold text-slate-900">
        {{ status === 'suspended' ? 'Cuenta suspendida' : 'Cuenta en verificación' }}
      </h1>

      <p class="text-xs text-slate-600 leading-relaxed">
        {{
          status === 'suspended'
            ? 'Tu acceso como conductor está suspendido y no puedes realizar carreras. Contacta a soporte o al administrador de Rumbbo.'
            : 'Tu postulación está en revisión por el equipo de Rumbbo. Mientras se verifica, no puedes ver carreras ni activar cobros.'
        }}
      </p>

      <button
        type="button"
        @click="signOut"
        class="w-full py-3 rounded-2xl border border-slate-300 text-slate-700 font-bold text-sm inline-flex items-center justify-center gap-2"
      >
        <LogOut class="w-4 h-4" />
        Cerrar sesión
      </button>
    </div>
  </div>
</template>