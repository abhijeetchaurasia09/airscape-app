import { useCallback, useEffect, useMemo, useState } from 'react';
import { Layout, type NavPage } from './components/Layout';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssistantPage } from './pages/AssistantPage';
import { DashboardPage } from './pages/DashboardPage';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage';
import { PollutionMapPage } from './pages/PollutionMapPage';
import { PredictionPage } from './pages/PredictionPage';
import { ProjectOverviewPage } from './pages/ProjectOverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import type {
  AlertEvent,
  AlertRule,
  CitySearchResult,
  CurrentAqiResponse,
  PredictionResponse,
} from './types/aqi';

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [selectedLocation, setSelectedLocation] = useState<{
    name: string;
    lat?: number;
    lon?: number;
  }>({ name: 'Delhi', lat: 28.6139, lon: 77.209 });

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return true;
  });

  const [liveData, setLiveData] = useState<CurrentAqiResponse | null>(null);
  const [liveLoading, setLiveLoading] = useState<boolean>(true);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [predLoading, setPredLoading] = useState<boolean>(false);
  const [predError, setPredError] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<AlertEvent[]>([]);
  const [alertHistory, setAlertHistory] = useState<AlertEvent[]>([]);
  const [alertsLoading, setAlertsLoading] = useState<boolean>(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const fetchLive = useCallback(async (loc: { name: string; lat?: number; lon?: number }) => {
    setLiveLoading(true);
    setLiveError(null);
    try {
      const params = new URLSearchParams({ city: loc.name });
      if (loc.lat !== undefined && loc.lon !== undefined) {
        params.set('lat', String(loc.lat));
        params.set('lon', String(loc.lon));
      }
      const res = await fetch(`/api/aqi/current?${params.toString()}`);
      const json = (await res.json()) as CurrentAqiResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to retrieve live air quality data');
      setLiveData(json);
    } catch (err) {
      setLiveError((err as Error).message);
    } finally {
      setLiveLoading(false);
    }
  }, []);

  const fetchPrediction = useCallback(async (loc: { name: string; lat?: number; lon?: number }) => {
    setPredLoading(true);
    setPredError(null);
    try {
      const params = new URLSearchParams({ city: loc.name });
      if (loc.lat !== undefined && loc.lon !== undefined) {
        params.set('lat', String(loc.lat));
        params.set('lon', String(loc.lon));
      }
      const res = await fetch(`/api/aqi/predict?${params.toString()}`);
      const json = (await res.json()) as PredictionResponse & { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to compute 24-hour prediction');
      setPrediction(json);
    } catch (err) {
      setPredError((err as Error).message);
    } finally {
      setPredLoading(false);
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    setAlertsLoading(true);
    setAlertsError(null);
    try {
      const res = await fetch('/api/alerts');
      const data = (await res.json()) as { alerts?: AlertRule[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to load alert rules');
      setAlerts(data.alerts ?? []);
    } catch (err) {
      setAlertsError((err as Error).message || 'Failed to load alert rules');
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  const fetchAlertHistory = useCallback(async () => {
    setAlertsLoading(true);
    try {
      const res = await fetch('/api/alerts/history');
      const data = (await res.json()) as { events?: AlertEvent[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to load alert history');
      setAlertHistory(data.events ?? []);
    } catch (err) {
      setAlertsError((err as Error).message || 'Failed to load alert history');
    } finally {
      setAlertsLoading(false);
    }
  }, []);

  const evaluateAlerts = useCallback(async (loc: { name: string; lat?: number; lon?: number }) => {
    try {
      const res = await fetch('/api/alerts/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: loc.name, lat: loc.lat, lon: loc.lon }),
      });
      const data = (await res.json()) as {
        activeAlerts?: AlertEvent[];
        history?: AlertEvent[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to evaluate alert thresholds');
      setActiveAlerts(data.activeAlerts ?? []);
      setAlertHistory(data.history ?? []);
      setAlertsError(null);
    } catch (err) {
      setAlertsError((err as Error).message || 'Failed to evaluate alert thresholds');
    }
  }, []);

  useEffect(() => {
    fetchLive(selectedLocation);
    fetchPrediction(selectedLocation);
    evaluateAlerts(selectedLocation);
  }, [selectedLocation, fetchLive, fetchPrediction, evaluateAlerts]);

  useEffect(() => {
    fetchAlerts();
    fetchAlertHistory();
  }, [fetchAlerts, fetchAlertHistory]);

  function handleSelectCity(city: CitySearchResult) {
    setSelectedLocation((prev) => {
      if (prev.name.toLowerCase() !== city.name.toLowerCase()) {
        setLiveData(null);
        setPrediction(null);
        setActiveAlerts([]);
      }
      return {
        name: city.name,
        lat: city.latitude,
        lon: city.longitude,
      };
    });
  }

  async function handleCreateAlert(city: string, threshold: number, label: string) {
    const res = await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city, threshold, label }),
    });
    const json = (await res.json()) as { alert?: AlertRule; error?: string };
    if (!res.ok) throw new Error(json.error || 'Failed to create alert');
    if (json.alert) {
      setAlerts((prev) => [json.alert!, ...prev]);
      evaluateAlerts(selectedLocation);
    }
  }

  async function handleToggleAlert(id: number, enabled: boolean) {
    const res = await fetch(`/api/alerts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'Failed to update alert status');
    }
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, enabled } : a)));
    evaluateAlerts(selectedLocation);
  }

  async function handleDeleteAlert(id: number) {
    const res = await fetch(`/api/alerts/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'Failed to delete alert rule');
    }
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    evaluateAlerts(selectedLocation);
  }

  async function handleAckAlert(id: number) {
    const res = await fetch(`/api/alerts/history/${id}/ack`, { method: 'POST' });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'Failed to acknowledge alert');
    }
    setAlertHistory((prev) => prev.map((ev) => (ev.id === id ? { ...ev, acknowledged: true } : ev)));
  }

  async function handleClearAlertHistory() {
    const res = await fetch('/api/alerts/history', { method: 'DELETE' });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'Failed to clear alert history');
    }
    setAlertHistory([]);
  }

  const triggeredAlert = useMemo(() => {
    if (!liveData || liveData.aqi === null) return null;
    return (
      alerts.find(
        (rule) =>
          rule.enabled &&
          rule.city.toLowerCase() === liveData.city.toLowerCase() &&
          liveData.aqi! >= rule.threshold
      ) ?? null
    );
  }, [alerts, liveData]);

  return (
    <Layout
      activePage={activePage}
      onNavigate={setActivePage}
      selectedCity={liveData?.city ?? selectedLocation.name}
      selectedCountry={liveData?.country}
      stationName={liveData?.stationName}
      onSelectCity={handleSelectCity}
      onRefresh={() => {
        fetchLive(selectedLocation);
        fetchPrediction(selectedLocation);
        evaluateAlerts(selectedLocation);
      }}
      refreshing={liveLoading}
      isDark={isDark}
      onToggleTheme={() => setIsDark((d) => !d)}
      alerts={alerts}
      triggeredAlert={triggeredAlert}
      activeAlerts={activeAlerts}
      alertHistory={alertHistory}
      currentAqi={liveData?.aqi ?? null}
    >
      {activePage === 'dashboard' && (
        <DashboardPage
          data={liveData}
          prediction={prediction}
          loading={liveLoading}
          error={liveError}
          predLoading={predLoading}
          predError={predError}
          isDark={isDark}
          onRetry={() => fetchLive(selectedLocation)}
          onRetryPrediction={() => fetchPrediction(selectedLocation)}
          onNavigate={setActivePage}
          onQuickSelectCity={handleSelectCity}
        />
      )}

      {activePage === 'monitoring' && (
        <LiveMonitoringPage
          data={liveData}
          loading={liveLoading}
          error={liveError}
          onRetry={() => fetchLive(selectedLocation)}
          alerts={alerts}
          activeAlerts={activeAlerts}
          alertHistory={alertHistory}
          alertsLoading={alertsLoading}
          alertsError={alertsError}
          onRetryAlerts={() => {
            fetchAlerts();
            fetchAlertHistory();
            evaluateAlerts(selectedLocation);
          }}
          onCreateAlert={handleCreateAlert}
          onToggleAlert={handleToggleAlert}
          onDeleteAlert={handleDeleteAlert}
          onAckAlert={handleAckAlert}
          onClearAlertHistory={handleClearAlertHistory}
        />
      )}

      {activePage === 'map' && (
        <PollutionMapPage
          data={liveData}
          loading={liveLoading}
          error={liveError}
          onRetry={() => fetchLive(selectedLocation)}
          isDark={isDark}
          onSelectCity={handleSelectCity}
        />
      )}

      {activePage === 'prediction' && (
        <PredictionPage
          prediction={prediction}
          loading={predLoading}
          error={predError}
          onRetry={() => fetchPrediction(selectedLocation)}
        />
      )}

      {activePage === 'analytics' && (
        <AnalyticsPage selectedCity={liveData?.city ?? selectedLocation.name} />
      )}

      {activePage === 'assistant' && (
        <AssistantPage
          liveData={liveData}
          selectedCity={liveData?.city ?? selectedLocation.name}
        />
      )}

      {activePage === 'overview' && <ProjectOverviewPage />}

      {activePage === 'settings' && (
        <SettingsPage
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          selectedCity={liveData?.city ?? selectedLocation.name}
          onSelectCity={handleSelectCity}
          alerts={alerts}
          alertHistory={alertHistory}
          alertsLoading={alertsLoading}
          alertsError={alertsError}
          onRetryAlerts={() => {
            fetchAlerts();
            fetchAlertHistory();
            evaluateAlerts(selectedLocation);
          }}
          onCreateAlert={handleCreateAlert}
          onToggleAlert={handleToggleAlert}
          onDeleteAlert={handleDeleteAlert}
          onAckAlert={handleAckAlert}
          onClearAlertHistory={handleClearAlertHistory}
        />
      )}
    </Layout>
  );
}
