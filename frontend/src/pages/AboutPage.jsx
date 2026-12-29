import { Link } from 'react-router-dom'
import AboutHero from '../components/about/AboutHero.jsx'
import ArchitecturePipeline from '../components/about/ArchitecturePipeline.jsx'
import ProblemCard from '../components/about/ProblemCard.jsx'
import SecurityComparison from '../components/about/SecurityComparison.jsx'
import TechnologyCard from '../components/about/TechnologyCard.jsx'
import Footer from '../components/Footer.jsx'
import { ABOUT_PROBLEMS, TECH_STACK } from '../data/aboutContent.js'
import { useScrollReveal } from '../hooks/useScrollReveal.js'
import '../styles/about.css'

function AboutPage({ onReplay }) {
  const [problemRef, problemVisible] = useScrollReveal()
  const [techRef, techVisible] = useScrollReveal()
  const [ctaRef, ctaVisible] = useScrollReveal()

  return (
    <div className="site-page about-page">
      <main className="site-main">
        {/* 1. About Hero Section */}
        <AboutHero />

        {/* 2. Problem Statement Section */}
        <section
          ref={problemRef}
          className={`section about-section ${problemVisible ? 'reveal--visible' : ''}`.trim()}
          aria-labelledby="problems-heading"
        >
          <div className="section__header">
            <span className="section__eyebrow">The Challenge</span>
            <h2 id="problems-heading" className="section__title">
              Every connection introduces a responsibility.
            </h2>
            <p className="section__subtitle">
              Hover or focus each card to see the everyday risks that make centralized
              IoT security visibility essential.
            </p>
          </div>

          <div className="problem-grid">
            {ABOUT_PROBLEMS.map((problem, index) => (
              <ProblemCard
                key={problem.id}
                problem={problem}
                index={index}
                visible={problemVisible}
              />
            ))}
          </div>
        </section>

        {/* 3. Interactive System Architecture Pipeline */}
        <ArchitecturePipeline />

        {/* 4. Interactive Comparison Section */}
        <SecurityComparison />

        {/* 5. Technology Stack Section */}
        <section
          ref={techRef}
          className={`section about-section ${techVisible ? 'reveal--visible' : ''}`.trim()}
          aria-labelledby="tech-heading"
        >
          <div className="section__header">
            <span className="section__eyebrow">Technology Stack</span>
            <h2 id="tech-heading" className="section__title">
              Transparent Engineering Roadmap
            </h2>
            <p className="section__subtitle">
              Clearly marked badges reflect what is already built today versus what is
              planned for future backend and ML milestones.
            </p>
          </div>

          <div className="tech-grid">
            {TECH_STACK.map((tech, index) => (
              <TechnologyCard
                key={tech.id}
                tech={tech}
                index={index}
                visible={techVisible}
              />
            ))}
          </div>
        </section>

        {/* 6. Final Call to Action */}
        <section
          ref={ctaRef}
          className={`section about-cta ${ctaVisible ? 'reveal--visible' : ''}`.trim()}
          aria-labelledby="about-cta-heading"
        >
          <div className="about-cta__card">
            <span className="section__eyebrow">Get Started</span>
            <h2 id="about-cta-heading" className="about-cta__title">
              Build a more secure connected world.
            </h2>
            <p className="about-cta__text">
              Explore the modeled endpoints or preview where operator access will live in
              upcoming SENTINEL milestones.
            </p>
            <div className="about-cta__actions">
              <Link to="/devices" className="btn-primary">
                <span>Explore Devices</span>
                <svg viewBox="0 0 16 16" fill="none" width="15" height="15" aria-hidden="true">
                  <path
                    d="M3.5 8H12.5M9 4.5L12.5 8L9 11.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
              <Link to="/login" className="btn-secondary">
                <span>Explore SENTINEL</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer onReplay={onReplay} />
    </div>
  )
}

export default AboutPage
