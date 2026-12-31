<script setup lang="ts">
import type { CarCategory } from '../services/pricingService'

defineProps<{
  variant: CarCategory
}>()
</script>

<template>
  <!-- Compacto (Go) -->
  <svg v-if="variant === 'go'" viewBox="0 0 64 28" class="w-11 h-5" fill="none" aria-hidden="true">
    <path
      d="M9 19h46l-2-6.5-8.5-5.5H22L14 12.5 9 19Z"
      fill="currentColor"
      fill-opacity="0.16"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linejoin="round"
    />
    <circle cx="19" cy="20" r="4.2" fill="currentColor" />
    <circle cx="46" cy="20" r="4.2" fill="currentColor" />
  </svg>

  <!-- Sedán (Plus) -->
  <svg v-else-if="variant === 'plus'" viewBox="0 0 68 28" class="w-12 h-5" fill="none" aria-hidden="true">
    <path
      d="M6 19h56l-2.5-5.5-11-1.5-8.5-5.5H22l-6 6-10 1.5V19Z"
      fill="currentColor"
      fill-opacity="0.16"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linejoin="round"
    />
    <circle cx="18" cy="20" r="4.2" fill="currentColor" />
    <circle cx="50" cy="20" r="4.2" fill="currentColor" />
  </svg>

  <!-- SUV / Camioneta (Max) -->
  <svg v-else viewBox="0 0 68 28" class="w-12 h-5" fill="none" aria-hidden="true">
    <path
      d="M6 19.5h56V11l-4-5.5H15L9 11.5 6 13v6.5Z"
      fill="currentColor"
      fill-opacity="0.16"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linejoin="round"
    />
    <circle cx="18" cy="20.5" r="4.4" fill="currentColor" />
    <circle cx="50" cy="20.5" r="4.4" fill="currentColor" />
  </svg>
</template>