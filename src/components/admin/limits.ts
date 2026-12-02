/** Plan limits used for the usage warnings. Defaults are Supabase's Free plan; admins can change them in Settings. */
export interface PlanLimits {
  databaseMb: number;
  storageGb: number;
  egressGb: number;
  monthlyUsers: number;
}

export const FREE_PLAN: PlanLimits = { databaseMb: 500, storageGb: 1, egressGb: 5, monthlyUsers: 50000 };
const KEY = 'realfeed.admin.limits';

export function loadLimits(): PlanLimits {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PlanLimits> | null;
    if (!saved) return FREE_PLAN;
    const pick = (value: unknown, fallback: number) => (typeof value === 'number' && value > 0 && Number.isFinite(value) ? value : fallback);
    return {
      databaseMb: pick(saved.databaseMb, FREE_PLAN.databaseMb),
      storageGb: pick(saved.storageGb, FREE_PLAN.storageGb),
      egressGb: pick(saved.egressGb, FREE_PLAN.egressGb),
      monthlyUsers: pick(saved.monthlyUsers, FREE_PLAN.monthlyUsers),
    };
  } catch {
    return FREE_PLAN;
  }
}

export function saveLimits(limits: PlanLimits) {
  try {
    localStorage.setItem(KEY, JSON.stringify(limits));
  } catch {
    /* private mode: limits last for this visit only */
  }
}
