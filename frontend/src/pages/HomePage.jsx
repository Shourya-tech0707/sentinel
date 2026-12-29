import { useCallback } from 'react'
import ArchitectureFlow from '../components/ArchitectureFlow.jsx'
import CapabilityCard from '../components/CapabilityCard.jsx'
import Footer from '../components/Footer.jsx'
import HeroSection from '../components/HeroSection.jsx'
import IoTNetwork from '../components/IoTNetwork.jsx'
import { CORE_CAPABILITIES } from '../data/landingContent.js'
import { useScrollReveal } from '../hooks/useScrollReveal.js'

function HomePage({ onReplay }) {
  const [capsRef, capsVisible] = useScrollReveal()

  const handleExploreDemo = useCallback(() => {
    const target = document.getElementById('iot-network')
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  return (
    <div className="site-page">
      <main className="site-main">
        <HeroSection onExploreDemo={handleExploreDemo} />

        <IoTNetwork />

        {/* Core Capabilities Section */}
        <section
          ref={capsRef}
          className={`section caps-section ${capsVisible ? 'reveal--visible' : ''}`.trim()}
          aria-labelledby="capabilities-heading"
        >
          <div className="section__header">
            <span className="section__eyebrow">Core Capabilities · Planned Features</span>
            <h2 id="capabilities-heading" className="section__title">
              Built for Complete IoT Visibility
            </h2>
            <p className="section__subtitle">
              Four coordinated pillars designed to keep connected devices understandable,
              monitored, and ready for investigation.
            </p>
          </div>

          <div className="caps-grid">
            {CORE_CAPABILITIES.map((capability, index) => (
              <CapabilityCard
                key={capability.id}
                capability={capability}
                index={index}
                visible={capsVisible}
              />
            ))}
          </div>
        </section>

        <ArchitectureFlow />
      </main>

      <Footer onReplay={onReplay} />
    </div>
  )
}

export default HomePage
