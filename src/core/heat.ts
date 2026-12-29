import { HeatBand, Tablet } from "./types.js";

const HALF_LIFE_DAYS = 7;
const MS_PER_DAY = 86_400_000;

/**
 * Computes thermal score (0..100) for a wax tablet:
 * - Sealed tablets are frozen (0) and consume 0 tokens.
 * - Mounted slots (1..6) and open handoffs stay warm automatically.
 * - Untouched tablets cool exponentially (7-day half-life) and drop off the map below 15.
 */
export function computeHeat(tablet: Tablet, nowMs = Date.now()): { heat: number; band: HeatBand } {
  if (tablet.sealed) {
    return { heat: 0, band: "cold" };
  }

  const lastMs = Date.parse(tablet.lastTouchedAt || tablet.updatedAt || tablet.createdAt);
  const ageDays = Number.isFinite(lastMs) ? Math.max(0, (nowMs - lastMs) / MS_PER_DAY) : 0;

  // Base thermal energy decays smoothly over time.
  const decay = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
  const freqBonus = Math.min(18, Math.log2(Math.max(1, tablet.touchCount) + 1) * 5);
  const slotBonus = tablet.slot !== null ? 16 : 0;
  const openHandoffBonus = tablet.handoffs.some((h) => h.status === "open") ? 22 : 0;

  let heat = Math.round(Math.min(100, (78 + freqBonus) * decay + slotBonus * Math.max(0.4, decay) + openHandoffBonus));

  if (tablet.pinned) {
    heat = Math.max(85, heat);
  }
  if (tablet.slot !== null || tablet.handoffs.some((h) => h.status === "open")) {
    heat = Math.max(65, heat);
  }

  heat = Math.max(0, Math.min(100, heat));

  const band: HeatBand =
    heat >= 65 ? "hot" : heat >= 25 ? "warm" : heat >= 15 ? "cool" : "cold";

  return { heat, band };
}
