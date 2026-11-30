import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Map as MapIcon,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AlertEvent, AlertRule, CitySearchResult } from '../types/aqi';
import { formatTimestamp } from '../utils/aqiTheme';
import { CitySearchBar } from './CitySearchBar';

export type NavPage =
  | 'dashboard'
  | 'monitoring'
  | 'map'
  | 'prediction'
  | 'analytics'
  | 'assistant'
  | 'overview'
  | 'settings';

interface NavItem {
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', icon: Activity },
  { id: 'map', label: 'Pollution Map', icon: MapIcon },
  { id: 'prediction', label: 'AQI Prediction', icon: TrendingUp },
  { id: 'analytics', label: 'Historical Analytics', icon: BarChart3 },
  { id: 'assistant', label: 'AI Assistant', icon: MessageSquare },
  { id: 'overview', label: 'Project Overview', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function AirscapeMark({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-3 shrink-0">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#7C3AED] ring-1 ring-[#8B5CF6]/40 shadow-[0_0_16px_rgba(139,92,246,0.22)] dark:bg-[#8B5CF6]/20 dark:text-[#A78BFA]">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3c-4.5 3.5-7 7.2-7 10.5A7 7 0 0 0 19 13.5C19 10.2 16.5 6.5 12 3z" />
          <path d="M8.5 14.5c1.5-1.2 3.2-1.8 5.2-1.8 1.2 0 2.3.3 3.3.8" opacity="0.8" />
        </svg>
      </div>
      {!collapsed && (
        <span className="font-display text-sm font-bold tracking-[0.08em] text-[#181826] dark:text-[#F5F3FF] whitespace-nowrap">
          AIRSCAPE
        </span>
      )}
    </div>
  );
}

interface LayoutProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  selectedCity: string;
  selectedCountry?: string;
  stationName?: string;
  onSelectCity: (city: CitySearchResult) => void;
  onRefresh: () => void;
  refreshing: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  alerts: AlertRule[];
  triggeredAlert: AlertRule | null;
  activeAlerts: AlertEvent[];
  alertHistory: AlertEvent[];
  currentAqi: number | null;
  children: ReactNode;
}

export function Layout({
  activePage,
  onNavigate,
  selectedCity,
  selectedCountry,
  stationName,
  onSelectCity,
  onRefresh,
  refreshing,
  isDark,
  onToggleTheme,
  alerts,
  triggeredAlert,
  activeAlerts,
  alertHistory,
  currentAqi,
  children,
}: LayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [alertsMenuOpen, setAlertsMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const alertsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsMenuOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeAlertCount = alerts.filter((a) => a.enabled).length;
  const hasAnyActiveWarning = Boolean(triggeredAlert) || activeAlerts.length > 0;
  const primaryActiveEvent = activeAlerts[0] ?? null;

  return (
    <div className="flex min-h-screen bg-[#F7F7FC] text-[#181826] dark:bg-[#101019] dark:text-[#F5F3FF]">
      {/* Desktop Vertical Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[#E2DFF0] bg-white transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] dark:border-[#303044] dark:bg-[#131320] ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-[#E2DFF0] px-4 dark:border-[#303044] ${
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="focus:outline-none"
            aria-label="AIRSCAPE Overview"
          >
            <AirscapeMark collapsed={sidebarCollapsed} />
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#5E5E75] transition-colors hover:bg-[#F0EEF9] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:bg-[#202033] dark:hover:text-[#F5F3FF]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5" aria-label="Primary Sidebar Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-150 ${
                  sidebarCollapsed ? 'justify-center' : ''
                } ${
                  active
                    ? 'bg-[#8B5CF6]/12 text-[#7C3AED] font-semibold shadow-[inset_0_0_0_1px_rgba(139,92,246,0.28)] dark:bg-[#202033] dark:text-[#F5F3FF]'
                    : 'text-[#5E5E75] hover:bg-[#F7F7FC] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:bg-[#191927] dark:hover:text-[#F5F3FF]'
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#8B5CF6] shadow-[0_0_10px_#8B5CF6]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active
                      ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                      : 'text-[#5E5E75] group-hover:text-[#7C3AED] dark:text-[#A1A1B5] dark:group-hover:text-[#A78BFA]'
                  }`}
                />
                {!sidebarCollapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E2DFF0] p-3 dark:border-[#303044]">
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-9 w-full items-center justify-center rounded-lg text-[#5E5E75] transition-colors hover:bg-[#F0EEF9] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:bg-[#202033] dark:hover:text-[#F5F3FF]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] px-3 py-2.5 dark:border-[#303044] dark:bg-[#191927]">
              <div className="text-[11px] font-semibold text-[#181826] dark:text-[#F5F3FF]">
                {selectedCity}
                {selectedCountry ? `, ${selectedCountry}` : ''}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                {stationName || 'Environmental Grid'}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#101019]/70 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[#E2DFF0] bg-white dark:border-[#303044] dark:bg-[#131320]">
            <div className="flex h-16 items-center justify-between border-b border-[#E2DFF0] px-4 dark:border-[#303044]">
              <AirscapeMark />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5E75] hover:bg-[#F0EEF9] dark:text-[#A1A1B5] dark:hover:bg-[#202033]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label="Mobile Navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#8B5CF6]/12 text-[#7C3AED] font-semibold dark:bg-[#202033] dark:text-[#F5F3FF]'
                        : 'text-[#5E5E75] hover:bg-[#F7F7FC] dark:text-[#A1A1B5] dark:hover:bg-[#191927]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[#8B5CF6] dark:text-[#A78BFA]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 border-b border-[#E2DFF0] bg-white/85 backdrop-blur-md dark:border-[#303044] dark:bg-[#101019]/85">
          <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            {/* Left: Mobile Menu Trigger + Current City & Location */}
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2DFF0] bg-white text-[#5E5E75] hover:text-[#181826] dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>

              <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-[#8B5CF6] dark:text-[#A78BFA]" aria-hidden="true" />
                <span className="truncate font-semibold text-[#181826] dark:text-[#F5F3FF]">
                  {selectedCity}
                  {selectedCountry ? `, ${selectedCountry}` : ''}
                </span>
                {stationName && (
                  <span className="hidden truncate text-xs text-[#5E5E75] dark:text-[#A1A1B5] md:inline">
                    · {stationName}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Search, Notification, Refresh, Theme Toggle, Profile */}
            <div className="flex items-center gap-2 shrink-0">
              <CitySearchBar selectedCity={selectedCity} onSelectCity={onSelectCity} />

              {/* Notifications */}
              <div ref={alertsRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAlertsMenuOpen((v) => !v)}
                  aria-label="Air quality notifications"
                  title="Threshold notifications"
                  className={`relative flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                    hasAnyActiveWarning
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'border-[#E2DFF0] bg-white text-[#5E5E75] hover:border-[#8B5CF6]/50 hover:text-[#181826] dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                  {hasAnyActiveWarning && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-500" />
                  )}
                </button>

                {alertsMenuOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-80 rounded-xl border border-[#E2DFF0] bg-white p-3.5 shadow-[0_18px_40px_rgba(16,16,25,0.22)] dark:border-[#303044] dark:bg-[#191927]">
                    <div className="flex items-center justify-between border-b border-[#E2DFF0] pb-2.5 dark:border-[#303044]">
                      <span className="text-xs font-bold text-[#181826] dark:text-[#F5F3FF]">
                        Smart Alerts ({activeAlertCount} rules · {activeAlerts.length} active)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsMenuOpen(false);
                          onNavigate('settings');
                        }}
                        className="text-[11px] font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
                      >
                        Configure
                      </button>
                    </div>
                    <div className="mt-2.5 space-y-2.5">
                      {activeAlerts.length > 0 && (
                        <div className="space-y-1.5 border-b border-[#E2DFF0] pb-2 dark:border-[#303044]">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                            Triggered Now ({selectedCity})
                          </div>
                          {activeAlerts.slice(0, 3).map((ev, idx) => (
                            <div
                              key={`${ev.alertType}-${idx}`}
                              className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-amber-200"
                            >
                              <div className="font-semibold">
                                {ev.alertType === 'threshold_exceeded'
                                  ? 'Threshold Exceeded'
                                  : ev.alertType === 'worsening_trend'
                                    ? 'Worsening Pollution Trend'
                                    : '24h Forecast Escalation'}
                              </div>
                              <div className="mt-0.5 leading-snug">{ev.message}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5E5E75] dark:text-[#A1A1B5]">
                          Configured Rules
                        </div>
                        {alerts.length === 0 ? (
                          <p className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                            No threshold alerts configured.
                          </p>
                        ) : (
                          alerts.slice(0, 3).map((rule) => (
                            <div key={rule.id} className="flex items-center justify-between text-xs">
                              <span className="truncate text-[#181826] dark:text-[#F5F3FF]">
                                {rule.city} · &gt; {rule.threshold} AQI
                              </span>
                              <span className="font-mono text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">
                                {rule.enabled ? 'Active' : 'Paused'}
                              </span>
                            </div>
                          ))
                        )}
                      </div>

                      {alertHistory.length > 0 && (
                        <div className="border-t border-[#E2DFF0] pt-2 dark:border-[#303044]">
                          <div className="flex items-center justify-between text-[10px] text-[#5E5E75] dark:text-[#A1A1B5]">
                            <span>Recent History ({alertHistory.length})</span>
                            <span className="font-mono">{formatTimestamp(alertHistory[0].createdAt)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Refresh */}
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                aria-label="Refresh air quality readings"
                title="Refresh readings"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2DFF0] bg-white text-[#5E5E75] transition-colors hover:border-[#8B5CF6]/50 hover:text-[#7C3AED] disabled:opacity-50 dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5] dark:hover:text-[#A78BFA]"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>

              {/* Light / Dark Theme Toggle */}
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Light mode' : 'Dark mode'}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2DFF0] bg-white text-[#5E5E75] transition-colors hover:border-[#8B5CF6]/50 hover:text-[#7C3AED] dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5] dark:hover:text-[#A78BFA]"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              {/* User Profile Menu */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  aria-label="User profile and workspace settings"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 text-[#7C3AED] transition-colors hover:bg-[#8B5CF6]/25 dark:bg-[#202033] dark:text-[#A78BFA]"
                >
                  <User className="h-4 w-4" />
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-[#E2DFF0] bg-white p-3.5 shadow-[0_18px_40px_rgba(16,16,25,0.22)] dark:border-[#303044] dark:bg-[#191927]">
                    <div className="border-b border-[#E2DFF0] pb-2.5 dark:border-[#303044]">
                      <div className="text-xs font-bold text-[#181826] dark:text-[#F5F3FF]">
                        Citizen Workspace
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                        Monitoring {selectedCity}
                      </div>
                    </div>
                    <div className="mt-2.5 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          onNavigate('settings');
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#181826] hover:bg-[#F7F7FC] dark:text-[#F5F3FF] dark:hover:bg-[#202033]"
                      >
                        <span>Alert &amp; System Settings</span>
                        <Settings className="h-3.5 w-3.5 text-[#8B5CF6]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleTheme();
                          setProfileMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#181826] hover:bg-[#F7F7FC] dark:text-[#F5F3FF] dark:hover:bg-[#202033]"
                      >
                        <span>{isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                        {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Active AQI Threshold / Trend / Forecast Alert Strip */}
        {hasAnyActiveWarning && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 sm:px-6 lg:px-8">
            <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>
                  {primaryActiveEvent ? (
                    <>
                      <strong>
                        [{primaryActiveEvent.dataSourceKind === 'station_observation' ? 'Live Ground Station' : 'Modeled CAMS Estimate'}]
                      </strong>{' '}
                      {primaryActiveEvent.message.replace(
                        /^\[(?:Modeled CAMS Estimate|Live Ground Station|Modeled Forecast Estimate)\]\s*/i,
                        ''
                      )}
                      {activeAlerts.length > 1 ? ` (+${activeAlerts.length - 1} more alert)` : ''}
                    </>
                  ) : triggeredAlert && currentAqi !== null ? (
                    <>
                      <strong>{triggeredAlert.label}:</strong> AQI in {selectedCity} is{' '}
                      <span className="font-mono font-semibold tabular-nums">{currentAqi}</span> (limit{' '}
                      <span className="font-mono font-semibold tabular-nums">{triggeredAlert.threshold}</span>).
                    </>
                  ) : null}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('monitoring')}
                className="shrink-0 font-semibold underline underline-offset-2 whitespace-nowrap"
              >
                Inspect Alerts
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
