<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Car, ArrowRight, Mail, Lock, User, Phone } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { invalidateProfileRoleCache } from '../router'
import {
  getMyProfile,
  getSafeAppRedirectUrl,
  toFriendlyAuthMessage,
} from '../lib/authClient'

const router = useRouter()
const route = useRoute()

const mode = ref<'login' | 'register'>('login')
const registerAs = ref<'passenger' | 'driver'>('passenger')

const fullName = ref('')
const phone = ref('')
const email = ref('')
const password = ref('')

const isLoading = ref(false)
const errorMsg = ref<string | null>(null)
const infoMsg = ref<string | null>(null)

const getSafeRedirectTarget = (): string => {
  const q = route.query.redirect
  if (typeof q === 'string' && q.startsWith('/') && !q.startsWith('//')) {
    return q
  }
  return '/'
}

const routeByProfile = async (userId: string, fallbackPath: string): Promise<string> => {
  const profile = await getMyProfile(userId)
  if (!profile) return fallbackPath
  if (profile.role === 'admin') return '/ops'
  if (profile.role === 'driver' && profile.driver_status === 'approved') return '/driver'
  if (profile.driver_status === 'pending') return '/driver/pending'
  return fallbackPath
}

onMounted(async () => {
  const { data } = await supabase.auth.getSession()
  if (data.session?.user) {
    invalidateProfileRoleCache()
    const target = await routeByProfile(data.session.user.id, getSafeRedirectTarget())
    await router.replace(target)
  }
})

const submitAuth = async (): Promise<void> => {
  errorMsg.value = null
  infoMsg.value = null

  const cleanEmail = email.value.trim()
  const cleanName = fullName.value.trim()
  const cleanPhone = phone.value.trim()

  if (!cleanEmail || password.value.length < 6) {
    errorMsg.value = 'Ingresa un correo válido y una contraseña de al menos 6 caracteres.'
    return
  }

  isLoading.value = true
  try {
    if (mode.value === 'register') {
      if (!cleanName) {
        errorMsg.value = 'Ingresa tu nombre y apellido.'
        return
      }

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password.value,
        options: {
          emailRedirectTo: getSafeAppRedirectUrl('/'),
          data: {
            full_name: cleanName,
            phone: cleanPhone || null,
            requested_role: registerAs.value,
          },
        },
      })

      if (error) {
        errorMsg.value = toFriendlyAuthMessage(error, 'No se pudo crear la cuenta.')
        return
      }

      invalidateProfileRoleCache()

      if (data.session?.user) {
        const nextRoute =
          registerAs.value === 'driver'
            ? '/driver/apply'
            : await routeByProfile(data.session.user.id, getSafeRedirectTarget())
        await router.replace(nextRoute)
      } else {
        infoMsg.value =
          registerAs.value === 'driver'
            ? 'Cuenta creada. Confirma tu correo, inicia sesión y completa los datos de tu vehículo.'
            : 'Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.'
        mode.value = 'login'
      }
      return
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: password.value,
    })

    if (error || !data.user) {
      errorMsg.value = toFriendlyAuthMessage(error, 'Correo o contraseña incorrectos.')
      return
    }

    invalidateProfileRoleCache()
    const target = await routeByProfile(data.user.id, getSafeRedirectTarget())
    await router.replace(target)
  } catch (err) {
    errorMsg.value = toFriendlyAuthMessage(err, 'No pudimos completar la solicitud.')
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div class="min-h-dvh bg-slate-100 flex items-center justify-center p-4">
    <div class="w-full max-w-sm bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4">
      <div class="flex items-center gap-2">
        <div class="w-8 h-8 rounded-lg bg-blue-700 text-white font-extrabold flex items-center justify-center text-sm">
          R
        </div>
        <span class="font-display font-extrabold text-blue-700 text-lg tracking-tight">Rumbbo</span>
      </div>

      <div class="space-y-1">
        <h1 class="font-display text-2xl font-extrabold text-slate-900 leading-tight">
          Muévete sin rodeos
        </h1>
        <p class="text-xs text-slate-500">
          Inicia sesión o crea tu cuenta como cliente o conductor.
        </p>
      </div>

      <div class="grid grid-cols-2 bg-slate-100 p-1 rounded-2xl text-xs font-bold">
        <button
          type="button"
          @click="mode = 'login'; errorMsg = null; infoMsg = null"
          class="py-2 rounded-xl transition"
          :class="mode === 'login' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'"
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          @click="mode = 'register'; errorMsg = null; infoMsg = null"
          class="py-2 rounded-xl transition"
          :class="mode === 'register' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'"
        >
          Crear cuenta
        </button>
      </div>

      <form @submit.prevent="submitAuth" class="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
        <div v-if="mode === 'register'" class="grid grid-cols-2 gap-1.5 bg-slate-200/70 p-1 rounded-xl text-[11px] font-bold">
          <button
            type="button"
            @click="registerAs = 'passenger'"
            class="py-1.5 rounded-lg transition"
            :class="registerAs === 'passenger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'"
          >
            Cliente
          </button>
          <button
            type="button"
            @click="registerAs = 'driver'"
            class="py-1.5 rounded-lg transition"
            :class="registerAs === 'driver' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'"
          >
            Conductor
          </button>
        </div>

        <template v-if="mode === 'register'">
          <label class="block space-y-1">
            <span class="text-[11px] font-bold text-slate-700">Nombre y apellido</span>
            <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-slate-200">
              <User class="w-4 h-4 text-blue-700 shrink-0" />
              <input
                v-model="fullName"
                type="text"
                placeholder="Ej. María Pérez"
                class="w-full text-sm outline-none"
              />
            </div>
          </label>

          <label class="block space-y-1">
            <span class="text-[11px] font-bold text-slate-700">Teléfono</span>
            <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-slate-200">
              <Phone class="w-4 h-4 text-blue-700 shrink-0" />
              <input
                v-model="phone"
                type="tel"
                placeholder="Ej. 0412-0000000"
                class="w-full text-sm outline-none"
              />
            </div>
          </label>
        </template>

        <label class="block space-y-1">
          <span class="text-[11px] font-bold text-slate-700">Correo electrónico</span>
          <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-slate-200">
            <Mail class="w-4 h-4 text-blue-700 shrink-0" />
            <input
              v-model="email"
              type="email"
              placeholder="tu@correo.com"
              class="w-full text-sm outline-none"
            />
          </div>
        </label>

        <label class="block space-y-1">
          <span class="text-[11px] font-bold text-slate-700">Contraseña</span>
          <div class="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-slate-200">
            <Lock class="w-4 h-4 text-blue-700 shrink-0" />
            <input
              v-model="password"
              type="password"
              placeholder="Mínimo 6 caracteres"
              class="w-full text-sm outline-none"
            />
          </div>
        </label>

        <button
          type="submit"
          :disabled="isLoading"
          class="w-full py-3 rounded-2xl bg-blue-700 text-white font-bold text-sm disabled:opacity-60"
        >
          {{
            isLoading
              ? 'Procesando...'
              : mode === 'register'
                ? registerAs === 'driver'
                  ? 'Continuar como conductor'
                  : 'Crear cuenta'
                : 'Entrar'
          }}
        </button>
      </form>

      <button
        type="button"
        @click="router.push('/driver/apply')"
        class="w-full rounded-2xl bg-blue-50/80 border border-blue-100 px-3.5 py-3 flex items-center justify-between text-left hover:bg-blue-50 transition"
      >
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Car class="w-4 h-4" />
          </div>
          <div>
            <p class="text-xs font-extrabold text-slate-900">¿Eres chofer Rumbbo?</p>
            <p class="text-[11px] text-slate-500">Postula tu vehículo para verificación</p>
          </div>
        </div>
        <ArrowRight class="w-4 h-4 text-blue-700 shrink-0" />
      </button>

      <p v-if="infoMsg" class="text-xs font-semibold text-emerald-700 text-center">{{ infoMsg }}</p>
      <p v-if="errorMsg" class="text-xs font-semibold text-rose-600 text-center">{{ errorMsg }}</p>
    </div>
  </div>
</template>