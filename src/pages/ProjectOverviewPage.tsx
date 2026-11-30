import { Cpu, Database, Layers, ShieldCheck, Sparkles, Telescope } from 'lucide-react';
import { motion } from 'motion/react';

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Atmospheric & Meteorological Ingestion',
    detail:
      'Queries Open-Meteo CAMS gridded atmospheric chemistry (PM2.5, PM10, NO₂, SO₂, CO, O₃), surface meteorology (temperature, humidity, wind, pressure), and optional physical WAQI ground-station feeds via Express API proxies.',
  },
  {
    step: '02',
    title: 'EPA 2024 NowCast & Modeled Grid Variation Engine',
    detail:
      'Applies official 2024 EPA concentration truncation, 12-hour NowCast weighting for particulates, 8h/1h gaseous breakpoints, and spatial deviation scoring across local grid coordinates to highlight modeled grid variation.',
  },
  {
    step: '03',
    title: 'Random Forest Forecasting & Holdout Validation',
    detail:
      'Trains a 28-tree Random Forest Regressor per city on lagged AQI, particulates, NO₂, cyclical hour encodings, and weather dispersion variables, reporting out-of-sample RMSE/MAE/R² and 90% split-conformal prediction intervals.',
  },
  {
    step: '04',
    title: 'Gemini Grounded Advisor & Smart Alerts',
    detail:
      'Injects live city telemetry, modeled grid deltas, and forecast trajectories into server-side Gemini prompts for safe activity guidance while evaluating SQLite threshold rules, 24h surges, and forecast escalations.',
  },
];

const TECH_STACK = [
  { label: 'Frontend', value: 'React 19 · TypeScript · Tailwind CSS v4 · Motion · Lucide Icons' },
  { label: 'Data Visualization & GIS', value: 'Leaflet + OpenStreetMap · Recharts Composed/Area/Bar/Line Charts' },
  { label: 'Backend & Persistence', value: 'Node.js · Express 4 · better-sqlite3 (WAL mode, indexed archival)' },
  { label: 'ML & AI Grounding', value: 'Custom TypeScript Random Forest Regressor · @google/genai (Gemini API)' },
  { label: 'Environmental Standards', value: '2024 US EPA AQI Breakpoints · 12h NowCast · WHO Air Quality Guidelines' },
];

const LIMITATIONS_AND_SCOPE = [
  {
    title: 'Atmospheric Grid Resolution vs. Street-Level Sensors',
    detail:
      'Open-Meteo CAMS provides ~11–40 km atmospheric reanalysis and forecast grids. Unless WAQI_API_TOKEN is supplied for physical stations, nearby city districts falling inside the same grid cell share modeled atmospheric values—explicitly disclosed across every map and table.',
  },
  {
    title: 'Non-Diagnostic Health Awareness',
    detail:
      'Walking, jogging, cycling, and respirator guidance follow EPA and WHO exposure tiers rather than clinical diagnoses. Users with respiratory or cardiovascular sensitivities are advised to consult healthcare professionals.',
  },
  {
    title: 'Future Scope',
    detail:
      'Direct CPCB / OpenAQ hyperlocal street-sensor fusion, spatial kriging interpolation across dense urban corridors, seasonal retraining pipelines, and outbound push/email/WhatsApp threshold alert webhooks.',
  },
];

export function ProjectOverviewPage() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-5xl space-y-8"
    >
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E2DFF0] bg-white p-6 shadow-[0_12px_32px_rgba(16,16,25,0.06)] dark:border-[#303044] dark:bg-[#191927] dark:shadow-[0_0_40px_rgba(139,92,246,0.08)] sm:p-8">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[#8B5CF6]/15 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hackathon Presentation · Urban Air Quality Intelligence Platform</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-4xl">
            AIRSCAPE — Scientific Environmental Intelligence for Citizens
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5] sm:text-[15px]">
            AIRSCAPE transforms raw atmospheric chemistry, official US EPA NowCast math, interactive modeled grid mapping,
            interpretable Random Forest forecasting, and grounded Gemini AI health advisories into an honest, real-time urban air quality platform.
          </p>
        </div>
      </section>

      {/* How AIRSCAPE Works */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold text-[#181826] dark:text-[#F5F3FF]">
            How AIRSCAPE Works
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {PIPELINE_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-[#E2DFF0] bg-white p-5 dark:border-[#303044] dark:bg-[#191927]"
            >
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-bold text-[#8B5CF6] dark:text-[#A78BFA]">
                  STAGE {item.step}
                </span>
              </div>
              <h3 className="mt-1.5 font-display text-base font-bold text-[#181826] dark:text-[#F5F3FF]">
                {item.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Technology Stack & Data Sources */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              Technology Stack
            </h2>
          </div>
          <div className="mt-4 space-y-3">
            {TECH_STACK.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-3.5 dark:border-[#303044] dark:bg-[#202033]"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
                  {item.label}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-[#181826] dark:text-[#F5F3FF]">
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] lg:col-span-6">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
              Data Sources &amp; Scientific Methodology
            </h2>
          </div>
          <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-3.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="font-bold text-[#181826] dark:text-[#F5F3FF]">
                Open-Meteo CAMS &amp; Weather API
              </div>
              <p className="mt-1">
                Supplies hourly modeled surface concentrations for PM2.5, PM10, NO₂, SO₂, CO, and O₃ alongside temperature, relative humidity, surface wind speed, and atmospheric pressure—cached persistently in SQLite.
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-3.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="font-bold text-[#181826] dark:text-[#F5F3FF]">
                Official 2024 US EPA AQI Engine
              </div>
              <p className="mt-1">
                Computes 12-hour NowCast PM2.5 and PM10 independently from 24-hour arithmetic means, enforces standard gas unit conversions (25°C, 1 atm), applies EPA truncation rules, and selects the maximum pollutant sub-index.
              </p>
            </div>
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-3.5 dark:border-[#303044] dark:bg-[#202033]">
              <div className="font-bold text-[#181826] dark:text-[#F5F3FF]">
                Optional Physical Ground Station Integration
              </div>
              <p className="mt-1">
                Supports <span className="font-mono">WAQI_API_TOKEN</span> for live physical monitoring sensors. When unconfigured, AIRSCAPE transparently labels all values as modeled atmospheric estimates rather than faking sensor readings.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Transparency, Limitations & Future Scope */}
      <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927]">
        <div className="flex items-center gap-2">
          <Telescope className="h-4 w-4 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#181826] dark:text-[#F5F3FF]">
            Limitations, Guardrails &amp; Future Scope
          </h2>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {LIMITATIONS_AND_SCOPE.map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#202033]"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#181826] dark:text-[#F5F3FF]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#8B5CF6] dark:text-[#A78BFA]" />
                <span>{item.title}</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>
    </motion.div>
  );
}
