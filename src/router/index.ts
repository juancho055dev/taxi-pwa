import { createRouter, createWebHistory } from 'vue-router'
import PassengerView from '../views/PassengerView.vue'
import DriverView from '../views/DriverView.vue'
import RideActiveView from '../views/RideActiveView.vue'
import RideSummaryView from '../views/RideSummaryView.vue'
import { supabase } from '../lib/supabase'
import { getMyProfileRole, type UserProfileRole } from '../services/roleService'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    requiresApprovedDriver?: boolean
    requiresAdmin?: boolean
  }
}

let cachedProfile: { value: UserProfileRole | null; fetchedAt: number } | null = null
const PROFILE_TTL_MS = 15_000
let authListenerBound = false

export function invalidateProfileRoleCache(): void {
  cachedProfile = null
}

function ensureAuthCacheListener(): void {
  if (authListenerBound || typeof window === 'undefined') return
  authListenerBound = true

  supabase.auth.onAuthStateChange((_event, session) => {
    invalidateProfileRoleCache()
    if (!session?.user) {
      cachedProfile = { value: null, fetchedAt: Date.now() }
    }
  })
}

async function getCachedProfileRole(): Promise<UserProfileRole | null> {
  ensureAuthCacheListener()
  const now = Date.now()
  if (cachedProfile && now - cachedProfile.fetchedAt < PROFILE_TTL_MS) {
    return cachedProfile.value
  }
  const value = await getMyProfileRole()
  cachedProfile = { value, fetchedAt: now }
  return value
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('../views/HomeView.vue') },
    { path: '/ride', name: 'passenger-ride', component: PassengerView },
    { path: '/passenger', redirect: '/ride' },
    { path: '/login', name: 'login', component: () => import('../views/AuthView.vue') },
    { path: '/account', name: 'account', component: () => import('../views/AuthView.vue') },
    { path: '/payments', name: 'payments', component: () => import('../views/HomeView.vue') },
    { path: '/history', name: 'history', component: () => import('../views/HomeView.vue') },
    { path: '/help', name: 'help', component: () => import('../views/HomeView.vue') },
    {
      path: '/ride-active',
      name: 'ride-active',
      component: RideActiveView,
      meta: { requiresAuth: true }
    },
    {
      path: '/ride-summary',
      name: 'ride-summary',
      component: RideSummaryView,
      meta: { requiresAuth: true }
    },
    {
      path: '/driver',
      name: 'driver',
      component: DriverView,
      meta: { requiresAuth: true, requiresApprovedDriver: true }
    },
    {
      path: '/driver/onboarding',
      name: 'driver-onboarding',
      component: () => import('../views/DriverApplicationView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/driver/pending',
      name: 'driver-pending',
      component: () => import('../views/DriverPendingView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/driver/indicators',
      name: 'driver-indicators',
      component: () => import('../views/DriverIndicatorsView.vue'),
      meta: { requiresAuth: true, requiresApprovedDriver: true }
    },
    {
      path: '/driver/earnings',
      name: 'driver-earnings',
      component: () => import('../views/DriverEarningsView.vue'),
      meta: { requiresAuth: true, requiresApprovedDriver: true }
    },
    { path: '/driver-profile', redirect: '/driver/onboarding' },
    {
      path: '/ops',
      name: 'ops',
      component: () => import('../views/OpsAdminView.vue'),
      meta: { requiresAuth: true, requiresAdmin: true }
    }
  ]
})

router.beforeEach(async (to) => {
  const needsAuth = Boolean(
    to.meta.requiresAuth || to.meta.requiresApprovedDriver || to.meta.requiresAdmin
  )
  if (!needsAuth) return true

  const profile = await getCachedProfileRole()

  if (!profile) {
    return {
      path: '/login',
      query: { redirect: to.fullPath }
    }
  }

  if (to.meta.requiresAdmin && profile.role !== 'admin') {
    return {
      path: '/',
      query: { notice: 'admin_only' }
    }
  }

  if (to.meta.requiresApprovedDriver) {
    const isApprovedDriver =
      profile.role === 'admin' ||
      (profile.role === 'driver' && profile.driver_status === 'approved')

    if (!isApprovedDriver) {
      return {
        path: '/driver/pending',
        query: {
          status: profile.driver_status === 'suspended' ? 'suspended' : 'pending_review'
        }
      }
    }
  }

  return true
})

export default router