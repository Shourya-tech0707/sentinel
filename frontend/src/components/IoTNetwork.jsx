import { useCallback, useState } from 'react'
import { RELAY_DEVICES } from '../data/landingContent.js'
import { useScrollReveal } from '../hooks/useScrollReveal.js'
import AgentRelay from './AgentRelay.jsx'
import DeviceInfoPanel from './DeviceInfoPanel.jsx'

function IoTNetwork() {
  const [selectedId, setSelectedId] = useState('temperature-sensor')
  const [signalKey, setSignalKey] = useState(0)
  const [sectionRef, visible] = useScrollReveal()

  const selectedDevice = RELAY_DEVICES.find((d) => d.id === selectedId) || null

  const handleSelectDevice = useCallback((deviceId) => {
    setSelectedId(deviceId)
    // Incrementing key retriggers the burst pulse animation on every click
    setSignalKey((prev) => prev + 1)
  }, [])

  return (
    <section
      id="iot-network"
      ref={sectionRef}
      className={`section network-section ${visible ? 'reveal--visible' : ''}`.trim()}
      aria-labelledby="network-heading"
    >
      <div className="section__header">
        <span className="section__eyebrow">Interactive Demo · Simulated Data</span>
        <h2 id="network-heading" className="section__title">
          Live IoT Relay Network
        </h2>
        <p className="section__subtitle">
          Select any connected endpoint to send a simulated telemetry pulse to SENTINEL and
          review its operational status and security condition.
        </p>
      </div>

      <div className="network-grid">
        <AgentRelay
          devices={RELAY_DEVICES}
          selectedId={selectedId}
          signalKey={signalKey}
          onSelect={handleSelectDevice}
        />

        <DeviceInfoPanel device={selectedDevice} />
      </div>
    </section>
  )
}

export default IoTNetwork
