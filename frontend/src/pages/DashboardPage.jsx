import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AnalyticsView from '../components/analytics/AnalyticsView.jsx'
import DashboardOverview from '../components/dashboard/DashboardOverview.jsx'
import DashboardSidebar from '../components/dashboard/DashboardSidebar.jsx'
import DashboardTopbar from '../components/dashboard/DashboardTopbar.jsx'
import DeviceManagementView from '../components/dashboard/DeviceManagementView.jsx'
import IncidentDetailsDrawer from '../components/dashboard/IncidentDetailsDrawer.jsx'
import SecurityAlertsView from '../components/dashboard/SecurityAlertsView.jsx'
import DeviceDetails from '../components/devices/DeviceDetails.jsx'
import SentinelNotification from '../components/SentinelNotification.jsx'
import SettingsPage from '../components/settings/SettingsPage.jsx'
import { PreferencesProvider, usePreferences } from '../context/PreferencesContext.jsx'
import { useBackendDevices } from '../hooks/useBackendDevices.js'
import { useBackendMonitoring } from '../hooks/useBackendMonitoring.js'
import { useDeviceSimulation } from '../hooks/useDeviceSimulation.js'
import '../styles/devices.css'
import '../styles/dashboard.css'
import '../styles/alerts.css'
import '../styles/analytics.css'
import '../styles/simplified.css'
import '../styles/settings.css'
import '../styles/themes.css'

function isHighPriorityNotification(notif) {
  if (!notif) return false
  return notif.risk === 'High' || notif.risk === 'Critical' || notif.tone === 'security'
}

const EMPTY_LIST = []

function formatActivityTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

function DashboardShell({ profile, authMode, onUpdateProfile, onSignOut, onUnauthorized }) {
  const isBackendMode = authMode === 'backend'
  const { prefs, playNotificationTone, t } = usePreferences()

  // Demo mode uses existing IndexedDB simulation (completely disabled when backend mode is active)
  const demo = useDeviceSimulation({
    enabled: !isBackendMode,
    persistenceKey: isBackendMode ? null : profile.email,
  })

  // Registered account mode uses authoritative FastAPI + SQLite state
  const backend = useBackendDevices({
    enabled: isBackendMode,
    accountKey: profile.email,
    onUnauthorized,
  })

  // Real backend health, MQTT status, telemetry summary, alerts & aggregated analytics
  const monitoring = useBackendMonitoring({
    enabled: isBackendMode,
    accountKey: profile.email,
    onUnauthorized,
    onRefreshDevices: backend.refresh,
  })

  const devices = isBackendMode ? backend.devices : demo.devices

  const summary = useMemo(() => {
    if (!isBackendMode) return demo.summary
    const active = monitoring.alertSummary?.active_alerts ?? 0
    const ack = monitoring.alertSummary?.acknowledged_alerts ?? 0
    const resolved = monitoring.alertSummary?.resolved_alerts ?? 0
    const highRisk = backend.summary.warnings ?? 0
    return {
      ...backend.summary,
      highRiskDevices: highRisk,
      activeAlerts: active,
      openAlerts: active,
      acknowledgedAlerts: ack,
      resolvedIncidents: resolved,
      unreadAlerts: active,
      totalIncidents: monitoring.alertSummary?.total_alerts ?? monitoring.alerts.length,
    }
  }, [isBackendMode, demo.summary, backend.summary, monitoring.alertSummary, monitoring.alerts.length])

  const backendEventLog = useMemo(() => {
    if (!isBackendMode || !monitoring.analytics?.recent_activity) return EMPTY_LIST
    return monitoring.analytics.recent_activity.map((item) => {
      const isUnavail =
        item.anomaly_detected === null || item.detection_method === 'unavailable'
      const isUnusual = item.anomaly_detected === true
      return {
        id: item.event_id,
        deviceName: item.device_name,
        title: isUnavail
          ? 'Analysis unavailable'
          : isUnusual
            ? 'Unusual reading'
            : 'Normal reading',
        detail: item.explanation,
        time: formatActivityTime(item.received_at),
        tone: isUnavail ? 'offline' : isUnusual ? 'warning' : 'normal',
      }
    })
  }, [isBackendMode, monitoring.analytics])

  const alerts = isBackendMode ? monitoring.alerts : demo.alerts
  const analyticsEvents = isBackendMode ? EMPTY_LIST : demo.analyticsEvents
  const eventLog = isBackendMode ? backendEventLog : demo.eventLog
  const notification = isBackendMode
    ? monitoring.alertNotification || backend.notification
    : demo.notification
  const dismissNotification = isBackendMode
    ? () => {
        if (monitoring.alertNotification) monitoring.dismissAlertNotification()
        else backend.dismissNotification()
      }
    : demo.dismissNotification

  const [activeSection, setActiveSection] = useState('overview')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [selectedDeviceId, setSelectedDeviceId] = useState(null)
  const [selectedIncidentId, setSelectedIncidentId] = useState(null)
  const [previewToast, setPreviewToast] = useState(null)

  const lastPlayedNotifIdRef = useRef(null)
  const previewTimerRef = useRef(null)

  useEffect(() => {
    if (!notification || notification.id === lastPlayedNotifIdRef.current) return
    lastPlayedNotifIdRef.current = notification.id
    if (prefs.notificationSounds) {
      if (!prefs.highPriorityOnly || isHighPriorityNotification(notification)) {
        playNotificationTone()
      }
    }
  }, [notification, prefs.notificationSounds, prefs.highPriorityOnly, playNotificationTone])

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current)
    }
  }, [])

  const handlePreviewNotification = useCallback(() => {
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current)
    setPreviewToast({
      id: `preview-${Date.now()}`,
      sender: 'SENTINEL',
      time: 'now',
      title: t('notif.sampleTitle'),
      message: t('notif.sampleMessage'),
      risk: 'Low',
      tone: 'info',
    })
    previewTimerRef.current = window.setTimeout(() => {
      setPreviewToast(null)
      previewTimerRef.current = null
    }, 4500)
  }, [t])

  const visibleToast = useMemo(() => {
    if (previewToast) return previewToast
    if (!notification || !prefs.inAppNotifications) return null
    if (prefs.highPriorityOnly && !isHighPriorityNotification(notification)) return null
    return notification
  }, [previewToast, notification, prefs.inAppNotifications, prefs.highPriorityOnly])

  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) || null,
    [devices, selectedDeviceId],
  )

  const selectedIncident = useMemo(
    () => alerts.find((a) => a.id === selectedIncidentId) || null,
    [alerts, selectedIncidentId],
  )

  const selectedIncidentDevice = useMemo(() => {
    if (!selectedIncident) return null
    return devices.find((d) => d.id === selectedIncident.deviceId) || null
  }, [selectedIncident, devices])

  const selectedDeviceIncidents = useMemo(() => {
    if (!selectedDeviceId) return EMPTY_LIST
    return alerts.filter((a) => a.deviceId === selectedDeviceId)
  }, [alerts, selectedDeviceId])

  const handleSelectDevice = useCallback((deviceId) => {
    setSelectedIncidentId(null)
    setSelectedDeviceId(deviceId)
  }, [])

  const handleSelectIncident = useCallback(
    (incidentId) => {
      setSelectedDeviceId(null)
      setSelectedIncidentId(incidentId)
      if (!isBackendMode) {
        demo.markAlertRead(incidentId)
      }
    },
    [isBackendMode, demo],
  )

  const handleRemoveDevice = useCallback(
    async (deviceId) => {
      if (isBackendMode) {
        const result = await backend.removeDevice(deviceId)
        if (result?.ok) {
          if (selectedDeviceId === deviceId) setSelectedDeviceId(null)
          monitoring.refreshMonitoring()
          monitoring.refreshAnalytics()
        }
        return result
      }
      if (selectedDeviceId === deviceId) {
        setSelectedDeviceId(null)
      }
      demo.removeDevice(deviceId)
      return { ok: true }
    },
    [selectedDeviceId, isBackendMode, backend, monitoring, demo],
  )

  const actions = useMemo(
    () =>
      isBackendMode
        ? null
        : {
            startDevice: demo.startDevice,
            shutdownDevice: demo.shutdownDevice,
            restartDevice: demo.restartDevice,
            isolateDevice: demo.isolateDevice,
            simulateFault: demo.simulateFault,
            simulateAbnormalActivity: demo.simulateAbnormalActivity,
            simulateUnauthorizedAccess: demo.simulateUnauthorizedAccess,
            restoreDevice: demo.restoreDevice,
          },
    [isBackendMode, demo],
  )

  const pageTitle = t(`page.${activeSection}`, t('page.overview'))

  return (
    <div
      className={`dash-shell ${sidebarCollapsed ? 'dash-shell--collapsed' : ''}`.trim()}
    >
      <DashboardSidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        profile={profile}
        unreadAlerts={summary.unreadAlerts}
        onSignOut={onSignOut}
      />

      <div className="dash-main-area">
        <DashboardTopbar
          pageTitle={pageTitle}
          profile={profile}
          isBackendMode={isBackendMode}
          alerts={alerts}
          unreadAlerts={summary.unreadAlerts}
          onMarkRead={isBackendMode ? monitoring.acknowledgeAlert : demo.markAlertRead}
          onMarkAllRead={isBackendMode ? undefined : demo.markAllAlertsRead}
          onSelectIncident={handleSelectIncident}
          onOpenAlertsSection={() => setActiveSection('alerts')}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSignOut={onSignOut}
        />

        <main className="dash-content">
          {isBackendMode && (backend.error || monitoring.monitoringError) && (
            <div
              role="alert"
              style={{
                marginBottom: '1rem',
                padding: '0.8rem 1rem',
                borderRadius: '14px',
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.36)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.8rem',
              }}
            >
              <span>{backend.error || monitoring.monitoringError}</span>
              <button
                type="button"
                className="dash-action-btn"
                onClick={() => {
                  backend.refresh()
                  monitoring.refreshMonitoring()
                  monitoring.refreshAnalytics()
                }}
              >
                Retry
              </button>
            </div>
          )}

          {activeSection === 'overview' && (
            <DashboardOverview
              summary={summary}
              devices={devices}
              alerts={alerts}
              eventLog={eventLog}
              isBackendMode={isBackendMode}
              loading={isBackendMode && backend.loading}
              monitoringState={isBackendMode ? monitoring.monitoringState : null}
              telemetrySummary={isBackendMode ? monitoring.telemetrySummary : null}
              lastUpdatedAt={isBackendMode ? monitoring.lastUpdatedAt : null}
              onRefreshMonitoring={
                isBackendMode
                  ? () => {
                      backend.refresh()
                      monitoring.refreshMonitoring()
                      monitoring.refreshAnalytics()
                    }
                  : undefined
              }
              selectedDeviceId={selectedDeviceId}
              onSelectSection={setActiveSection}
              onSelectDevice={handleSelectDevice}
              onAcknowledgeAlert={isBackendMode ? monitoring.acknowledgeAlert : demo.acknowledgeAlert}
              onSelectIncident={handleSelectIncident}
            />
          )}

          {activeSection === 'devices' && (
            <DeviceManagementView
              devices={devices}
              summary={summary}
              isBackendMode={isBackendMode}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={handleSelectDevice}
              onAddDevice={isBackendMode ? backend.addDevice : demo.addDevice}
              onEditDevice={isBackendMode ? backend.editDevice : demo.editDevice}
              onRemoveDevice={handleRemoveDevice}
              onIsolateDevice={isBackendMode ? undefined : demo.isolateDevice}
              onRestoreDevice={isBackendMode ? undefined : demo.restoreDevice}
              onResetWorkspace={isBackendMode ? undefined : demo.resetSimulation}
            />
          )}

          {activeSection === 'alerts' && (
            <SecurityAlertsView
              alerts={isBackendMode ? monitoring.pagedAlerts : alerts}
              devices={devices}
              isBackendMode={isBackendMode}
              monitoringState={isBackendMode ? monitoring.monitoringState : null}
              alertSummary={isBackendMode ? monitoring.alertSummary : null}
              alertFilters={isBackendMode ? monitoring.alertFilters : null}
              alertTotal={isBackendMode ? monitoring.alertTotal : 0}
              alertHasMore={isBackendMode ? monitoring.alertHasMore : false}
              loadingPage={isBackendMode ? monitoring.loadingAlertsPage : false}
              loadingMore={isBackendMode ? monitoring.loadingMoreAlerts : false}
              busyAlertId={isBackendMode ? monitoring.alertBusyId : null}
              actionError={isBackendMode ? monitoring.alertActionError : ''}
              onFilterChange={isBackendMode ? monitoring.updateAlertFilters : undefined}
              onLoadMore={isBackendMode ? monitoring.loadMoreAlerts : undefined}
              onSelectIncident={handleSelectIncident}
              onViewDevice={handleSelectDevice}
              onAcknowledge={isBackendMode ? monitoring.acknowledgeAlert : demo.acknowledgeAlert}
              onResolve={isBackendMode ? monitoring.resolveAlert : demo.resolveAlert}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsView
              devices={devices}
              alerts={alerts}
              analyticsEvents={analyticsEvents}
              isBackendMode={isBackendMode}
              backendAnalytics={isBackendMode ? monitoring.analytics : null}
              backendAnalyticsError={isBackendMode ? monitoring.analyticsError : ''}
              onBackendFilterChange={isBackendMode ? monitoring.updateAnalyticsParams : undefined}
              hasSampleHistory={!isBackendMode && summary.hasSampleHistory}
              onLoadSampleHistory={isBackendMode ? undefined : demo.loadSampleHistory}
              onClearSampleHistory={isBackendMode ? undefined : demo.clearSampleHistory}
              onInvestigateIncident={handleSelectIncident}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsPage
              profile={profile}
              isBackendMode={isBackendMode}
              onUpdateProfile={onUpdateProfile}
              onSignOut={onSignOut}
              onPreviewNotification={handlePreviewNotification}
            />
          )}

          <p className="dash-disclaimer">
            {isBackendMode
              ? 'SENTINEL Account · Persisted in local SQLite via FastAPI. Connects to local MQTT telemetry, B9.1 anomaly detection, and B10.1 explainable alerts when enabled.'
              : t('common.disclaimer')}
          </p>
        </main>
      </div>

      {/* Viewport-Fixed Device Details Drawer */}
      <DeviceDetails
        device={selectedDevice}
        actions={actions}
        relatedIncidents={selectedDeviceIncidents}
        onSelectIncident={handleSelectIncident}
        onUnauthorized={onUnauthorized}
        onClose={() => setSelectedDeviceId(null)}
      />

      {/* Viewport-Fixed Incident Investigation Drawer (Demo & Backend modes) */}
      <IncidentDetailsDrawer
        incident={selectedIncident}
        device={selectedIncidentDevice}
        onClose={() => setSelectedIncidentId(null)}
        onAcknowledge={isBackendMode ? monitoring.acknowledgeAlert : demo.acknowledgeAlert}
        onResolve={isBackendMode ? monitoring.resolveAlert : demo.resolveAlert}
        onViewDevice={handleSelectDevice}
        onIsolateDevice={isBackendMode ? undefined : demo.isolateDevice}
        onRestoreDevice={isBackendMode ? undefined : demo.restoreDevice}
      />

      {/* Smartphone-style In-Page Notification Toast */}
      {visibleToast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="dev-notif-toast">
            <SentinelNotification
              key={visibleToast.id}
              sender={visibleToast.sender}
              time={visibleToast.time}
              title={visibleToast.title}
              message={visibleToast.message}
              risk={visibleToast.risk}
              tone={visibleToast.tone}
              visible
            />
            <div className="b11-toast-actions">
              {visibleToast.alertId && (
                <button
                  type="button"
                  className="dev-notif-toast__close b11-toast-open"
                  onClick={() => {
                    const targetId = visibleToast.alertId
                    dismissNotification()
                    handleSelectIncident(targetId)
                  }}
                >
                  Open Incident →
                </button>
              )}
              <button
                type="button"
                className="dev-notif-toast__close"
                onClick={() => {
                  if (previewToast) setPreviewToast(null)
                  else dismissNotification()
                }}
                aria-label={t('notif.dismiss')}
              >
                {t('notif.dismiss')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function DashboardPage({ profile, authMode = 'demo', onUpdateProfile, onSignOut, onUnauthorized }) {
  return (
    <PreferencesProvider profileEmail={profile.email}>
      <DashboardShell
        key={`${authMode}:${profile.email}`}
        profile={profile}
        authMode={authMode}
        onUpdateProfile={onUpdateProfile}
        onSignOut={onSignOut}
        onUnauthorized={onUnauthorized}
      />
    </PreferencesProvider>
  )
}

export default DashboardPage
