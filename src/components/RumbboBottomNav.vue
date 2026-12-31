<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import { Home, Car, Wallet, User } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()

const items = [
  { id: 'home', label: 'Inicio', to: '/', icon: Home },
  { id: 'rides', label: 'Viajes', to: '/history', icon: Car },
  { id: 'wallet', label: 'Billetera', to: '/payments', icon: Wallet },
  { id: 'account', label: 'Cuenta', to: '/account', icon: User }
]

const isActive = (to: string) => {
  if (to === '/') return route.path === '/'
  return route.path.startsWith(to)
}
</script>

<template>
  <nav
    class="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 px-2 py-1.5 safe-area-pb"
    aria-label="Navegación principal"
  >
    <div class="max-w-lg mx-auto grid grid-cols-4 gap-1">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        @click="router.push(item.to)"
        class="flex flex-col items-center justify-center py-1.5 rounded-2xl transition text-[11px] font-bold"
        :class="
          isActive(item.to)
            ? 'text-blue-700 bg-blue-50'
            : 'text-slate-500 hover:text-slate-800'
        "
      >
        <component :is="item.icon" class="w-5 h-5 mb-0.5" />
        <span>{{ item.label }}</span>
      </button>
    </div>
  </nav>
</template>