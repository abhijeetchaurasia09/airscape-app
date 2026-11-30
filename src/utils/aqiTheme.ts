import type { AqiCategoryKey } from '../types/aqi';

export interface AqiVisualTokens {
  hex: string;
  textClass: string;
  subtleSurfaceClass: string;
  barClass: string;
  rangeLabel: string;
}

export const AQI_VISUALS: Record<AqiCategoryKey, AqiVisualTokens> = {
  good: {
    hex: '#10B981',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    subtleSurfaceClass: 'bg-emerald-500/10 border-emerald-500/30',
    barClass: 'bg-emerald-500',
    rangeLabel: '0–50',
  },
  moderate: {
    hex: '#A78BFA',
    textClass: 'text-[#7C3AED] dark:text-[#A78BFA]',
    subtleSurfaceClass: 'bg-[#8B5CF6]/10 border-[#8B5CF6]/30',
    barClass: 'bg-[#8B5CF6]',
    rangeLabel: '51–100',
  },
  sensitive: {
    hex: '#F59E0B',
    textClass: 'text-amber-600 dark:text-amber-400',
    subtleSurfaceClass: 'bg-amber-500/10 border-amber-500/30',
    barClass: 'bg-amber-500',
    rangeLabel: '101–150',
  },
  unhealthy: {
    hex: '#F97316',
    textClass: 'text-orange-600 dark:text-orange-400',
    subtleSurfaceClass: 'bg-orange-500/10 border-orange-500/30',
    barClass: 'bg-orange-500',
    rangeLabel: '151–200',
  },
  very_unhealthy: {
    hex: '#EF4444',
    textClass: 'text-red-600 dark:text-red-400',
    subtleSurfaceClass: 'bg-red-500/10 border-red-500/30',
    barClass: 'bg-red-500',
    rangeLabel: '201–300',
  },
  hazardous: {
    hex: '#E11D48',
    textClass: 'text-rose-600 dark:text-rose-400',
    subtleSurfaceClass: 'bg-rose-500/10 border-rose-500/30',
    barClass: 'bg-rose-500',
    rangeLabel: '301+',
  },
};

export function getAqiHexColor(aqi: number | null): string {
  if (aqi === null || !Number.isFinite(aqi)) return '#A1A1B5';
  if (aqi <= 50) return '#10B981';
  if (aqi <= 100) return '#A78BFA';
  if (aqi <= 150) return '#F59E0B';
  if (aqi <= 200) return '#F97316';
  if (aqi <= 300) return '#EF4444';
  return '#E11D48';
}

export function formatTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return (
    dt.toLocaleString('en-IN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  );
}
