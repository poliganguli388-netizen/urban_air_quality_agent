import { useEffect, useMemo, useState } from 'react';
import { AdvisoryPanel } from './components/AdvisoryPanel';
import { AirQualityAlertPanel } from './components/AirQualityAlertPanel';
import { AirQualityMapView } from './components/AirQualityMapView';
import {
  ActiveAlertBanner,
  GeoNoticeBanner,
  QuotaExceededBanner,
} from './components/AppAlertBanners';
import { Atmosphere3DView } from './components/Atmosphere3DView';
import { EpaReferenceView } from './components/EpaReferenceView';
import { HourlyForecastChart } from './components/HourlyForecastChart';
import { LocationToolbar } from './components/LocationToolbar';
import { PromptLabView } from './components/PromptLabView';
import { TelemetryPanel } from './components/TelemetryPanel';
import { TopBar, type ActiveTab } from './components/TopBar';
import { VitalKpiStrip } from './components/VitalKpiStrip';
import { VoiceAndSearchPanel } from './components/VoiceAndSearchPanel';
import { WorkspaceHistoryView } from './components/WorkspaceHistoryView';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { useAuth } from './contexts/AuthContext';
import { useAirQualityAlerts } from './hooks/useAirQualityAlerts';
import { useAirQualityTelemetry } from './hooks/useAirQualityTelemetry';
import { getAmbientBackgroundTheme } from './utils/ambientTheme';

export default function App() {
  const {
    user,
    savedAlertPrefs,
    savedProfilePrefs,
    syncProfilePreferences,
    syncAlertPreferences,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>('monitor');
  const [isDark, setIsDark] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const telemetry = useAirQualityTelemetry({
    user,
    savedProfilePrefs,
    syncProfilePreferences,
    setActiveTab,
  });

  const alerts = useAirQualityAlerts({
    user,
    savedAlertPrefs,
    syncAlertPreferences,
    snapshot: telemetry.snapshot,
    mode: telemetry.mode,
    selectedLocation: telemetry.selectedLocation,
    loadLiveTelemetry: telemetry.loadLiveTelemetry,
    setActiveTab,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const handleQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
  }, []);

  const handleRunScenarioTest = (scenarioId: string) => {
    setActiveTab('monitor');
    telemetry.handleSelectScenario(scenarioId);
  };

  const ambientBackgroundTheme = useMemo(
    () => getAmbientBackgroundTheme(telemetry.snapshot?.usAqi),
    [telemetry.snapshot?.usAqi]
  );

  const stationLabel = telemetry.snapshot
    ? `${telemetry.snapshot.location.name}${telemetry.snapshot.location.country ? `, ${telemetry.snapshot.location.country}` : ''}`
    : telemetry.selectedLocation.name;

  return (
    <div className="min-h-screen aura-canvas-bg text-slate-900 dark:text-slate-100 flex flex-col transition-colors relative overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:bg-slate-900 focus:text-white dark:focus:bg-sky-500 dark:focus:text-slate-950 focus:rounded-xl focus:shadow-lg"
      >
        Skip to main content
      </a>

      {gmpQuotaExceeded && <QuotaExceededBanner />}

      <div className="flex-1 flex min-w-0">
        <WorkspaceSidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          isDark={isDark}
          onToggleTheme={() => setIsDark((prev) => !prev)}
        />

        <div className="flex-1 flex flex-col min-w-0 relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden z-0"
          >
            <div
              className={`absolute inset-x-0 top-16 h-80 bg-gradient-to-b ${ambientBackgroundTheme.wash} transition-colors duration-700`}
            />
            <div
              className={`absolute -top-24 right-[8%] w-[420px] h-[420px] rounded-full blur-3xl animate-aura-float transition-colors duration-700 ${ambientBackgroundTheme.orbTop}`}
            />
            <div
              className={`absolute bottom-12 left-[6%] w-[360px] h-[360px] rounded-full blur-3xl animate-aura-float-alt transition-colors duration-700 ${ambientBackgroundTheme.orbBottom}`}
            />
          </div>

          <TopBar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            stationName={stationLabel}
            onLocateMe={telemetry.handleLocateMe}
            isLocating={telemetry.isLocating}
          />

          <main
            id="main-content"
            tabIndex={-1}
            className="relative z-10 flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5 focus:outline-none"
          >
            {alerts.activeAlertBanner && (
              <ActiveAlertBanner
                alert={alerts.activeAlertBanner}
                onDismiss={alerts.dismissAlertBanner}
              />
            )}

            {telemetry.geoNotice && (
              <GeoNoticeBanner
                message={telemetry.geoNotice}
                onDismiss={telemetry.dismissGeoNotice}
              />
            )}

            <div key={activeTab} className="space-y-5 animate-aura-enter">
              {activeTab === 'monitor' && (
                <>
                  <LocationToolbar
                    mode={telemetry.mode}
                    onModeChange={telemetry.handleModeChange}
                    selectedCityName={telemetry.selectedLocation.name}
                    onSelectLocation={telemetry.handleSelectLocation}
                    selectedScenarioId={telemetry.selectedScenarioId}
                    onSelectScenario={telemetry.handleSelectScenario}
                    isDark={isDark}
                    onToggleTheme={() => setIsDark((prev) => !prev)}
                    onLocateMe={telemetry.handleLocateMe}
                    isLocating={telemetry.isLocating}
                  />

                  <VitalKpiStrip
                    snapshot={telemetry.snapshot}
                    alertsEnabled={alerts.alertsEnabled}
                    alertThreshold={alerts.alertThreshold}
                    onToggleAlerts={() => void alerts.handleToggleAlerts()}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-5 space-y-5">
                      <TelemetryPanel
                        snapshot={telemetry.snapshot}
                        isLoading={telemetry.isTelemetryLoading}
                        error={telemetry.telemetryError}
                        onRefresh={() => void telemetry.loadLiveTelemetry(telemetry.selectedLocation)}
                      />
                      <AirQualityAlertPanel
                        snapshot={telemetry.snapshot}
                        alertsEnabled={alerts.alertsEnabled}
                        alertThreshold={alerts.alertThreshold}
                        permissionState={alerts.notificationPermission}
                        recentAlerts={alerts.recentAlerts}
                        onToggleAlerts={() => void alerts.handleToggleAlerts()}
                        onThresholdChange={alerts.handleAlertThresholdChange}
                        onSendTestAlert={() => void alerts.handleSendTestAlert()}
                      />
                      <HourlyForecastChart hourly={telemetry.snapshot?.hourly ?? []} />
                    </div>

                    <div className="lg:col-span-7">
                      <AdvisoryPanel
                        snapshot={telemetry.snapshot}
                        demographic={telemetry.demographic}
                        onDemographicChange={telemetry.handleDemographicChange}
                        activity={telemetry.activity}
                        onActivityChange={telemetry.setActivity}
                        onGenerateAdvisory={(overrideAct) => {
                          if (telemetry.snapshot) {
                            void telemetry.generateAdvisory(
                              telemetry.snapshot,
                              telemetry.demographic,
                              overrideAct ?? telemetry.activity,
                              telemetry.systemPrompt
                            );
                          }
                        }}
                        advisory={telemetry.advisory}
                        isGenerating={telemetry.isGenerating}
                        advisoryError={telemetry.advisoryError}
                        chatMessages={telemetry.chatMessages}
                        onSendChat={telemetry.handleSendChat}
                        isChatting={telemetry.isChatting}
                        systemPrompt={telemetry.systemPrompt}
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'map' && (
                <AirQualityMapView
                  snapshot={telemetry.snapshot}
                  onSelectCity={telemetry.handleSelectLocation}
                />
              )}

              {activeTab === '3d' && <Atmosphere3DView snapshot={telemetry.snapshot} />}

              {activeTab === 'voice' && (
                <VoiceAndSearchPanel
                  snapshot={telemetry.snapshot}
                  demographic={telemetry.demographic}
                />
              )}

              {activeTab === 'prompt-lab' && (
                <PromptLabView
                  systemPrompt={telemetry.systemPrompt}
                  onSavePrompt={telemetry.handleSavePrompt}
                  onRunScenarioTest={handleRunScenarioTest}
                />
              )}

              {activeTab === 'workspace' && (
                <WorkspaceHistoryView
                  snapshot={telemetry.snapshot}
                  advisory={telemetry.advisory}
                  demographic={telemetry.demographic}
                  activity={telemetry.activity}
                  onSelectCity={(loc) => {
                    setActiveTab('monitor');
                    telemetry.handleSelectLocation(loc);
                  }}
                />
              )}

              {activeTab === 'reference' && <EpaReferenceView />}
            </div>
          </main>

          <footer className="relative z-10 border-t border-slate-200/75 dark:border-white/[0.08] bg-white/75 dark:bg-[#0D121E]/85 backdrop-blur-sm">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Aura Urban Air Quality Assistant · Live atmospheric telemetry via Open-Meteo CAMS
              </span>
              <span>
                Environmental guidance only — not a substitute for clinical medical advice.
              </span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
