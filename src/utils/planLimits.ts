import { PlanTier } from '../types/kooleriq';

export const MAX_SHELVES_PER_DOOR = 10;
export const MAX_FACINGS_PER_SHELF = 10;
export const MAX_PRO_DOORS_PER_STORE = 25;

export interface TierEquipmentLimits {
  doorsPerStore: number;
  vendorExclusiveCoolers: number;
  displays: number;
  gravityFeeds: number;
}

export const TIER_EQUIPMENT_LIMITS: Record<PlanTier, TierEquipmentLimits> = {
  starter: {
    doorsPerStore: 2,
    vendorExclusiveCoolers: 1,
    displays: 2,
    gravityFeeds: 1,
  },
  pro: {
    doorsPerStore: MAX_PRO_DOORS_PER_STORE,
    vendorExclusiveCoolers: 5,
    displays: 10,
    gravityFeeds: 5,
  },
  enterprise: {
    doorsPerStore: 100,
    vendorExclusiveCoolers: 25,
    displays: 50,
    gravityFeeds: 25,
  },
};

export function getTierEquipmentLimits(
  planTier: PlanTier,
  doorQuota: number
): TierEquipmentLimits {
  const limits = TIER_EQUIPMENT_LIMITS[planTier];
  return {
    ...limits,
    doorsPerStore:
      planTier === 'pro'
        ? Math.max(1, Math.min(MAX_PRO_DOORS_PER_STORE, Math.floor(doorQuota || 1)))
        : limits.doorsPerStore,
  };
}
