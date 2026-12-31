import type { CarCategory } from './pricingService'

export interface PromoCodeRule {
  code: string
  label: string
  discountType: 'percent' | 'fixed_usd'
  value: number
  maxDiscountUsd: number
  minSubtotalUsd: number
  categories?: CarCategory[]
  expiresAt?: string // ISO date
  active: boolean
}

export interface PromoValidationResult {
  valid: boolean
  code: string
  message: string
  discountUsd: number
  rule?: PromoCodeRule
}

export const PROMO_CATALOG: Record<string, PromoCodeRule> = {
  RUMBBO25: {
    code: 'RUMBBO25',
    label: '25% OFF en tu Rumbbo',
    discountType: 'percent',
    value: 0.25,
    maxDiscountUsd: 2.5,
    minSubtotalUsd: 3.5,
    categories: ['go', 'plus'],
    active: true
  },
  TEQUES15: {
    code: 'TEQUES15',
    label: '15% OFF en Los Teques',
    discountType: 'percent',
    value: 0.15,
    maxDiscountUsd: 3.0,
    minSubtotalUsd: 3.0,
    active: true
  },
  RUMBBO1: {
    code: 'RUMBBO1',
    label: '$1.00 de descuento',
    discountType: 'fixed_usd',
    value: 1.0,
    maxDiscountUsd: 1.0,
    minSubtotalUsd: 4.0,
    active: true
  }
}

export function validatePromoCode(params: {
  rawCode: string
  category: CarCategory
  subtotalUsd: number
  now?: Date
}): PromoValidationResult {
  const code = params.rawCode.trim().toUpperCase()
  if (!code) {
    return { valid: false, code: '', message: 'Escribe un código promocional.', discountUsd: 0 }
  }

  const rule = PROMO_CATALOG[code]
  if (!rule || !rule.active) {
    return { valid: false, code, message: 'Ese cupón no existe o ya no está activo.', discountUsd: 0 }
  }

  const now = params.now ?? new Date()
  if (rule.expiresAt && now.getTime() > new Date(rule.expiresAt).getTime()) {
    return { valid: false, code, message: 'Este cupón ya venció.', discountUsd: 0 }
  }

  if (rule.categories && !rule.categories.includes(params.category)) {
    return {
      valid: false,
      code,
      message: `No aplica para ${params.category.toUpperCase()}.`,
      discountUsd: 0
    }
  }

  if (params.subtotalUsd < rule.minSubtotalUsd) {
    return {
      valid: false,
      code,
      message: `Mínimo $${rule.minSubtotalUsd.toFixed(2)} para usar ${code}.`,
      discountUsd: 0
    }
  }

  const rawDiscount =
    rule.discountType === 'percent' ? params.subtotalUsd * rule.value : rule.value
  const discountUsd = Math.round(Math.min(rule.maxDiscountUsd, rawDiscount) * 100) / 100

  return {
    valid: true,
    code,
    message: `${rule.label} (-$${discountUsd.toFixed(2)})`,
    discountUsd,
    rule
  }
}