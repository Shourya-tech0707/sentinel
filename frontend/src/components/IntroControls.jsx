function IntroControls({
  isPaused,
  isComplete,
  progressRef,
  onTogglePause,
  onReplay,
}) {
  return (
    <footer className="intro-dock" aria-label="Introduction playback controls">
      <div className="intro-progress">
        <div
          className="intro-progress__track"
          role="progressbar"
          aria-label="Introduction progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={isComplete ? 100 : undefined}
        >
          <div ref={progressRef} className="intro-progress__fill" />
        </div>
      </div>

      {isComplete ? (
        <button
          type="button"
          className="intro-pause-btn"
          onClick={onReplay}
        >
          <svg viewBox="0 0 16 16" fill="none" width="13" height="13" aria-hidden="true">
            <path
              d="M2.8 8A5.2 5.2 0 1 1 4.3 11.7"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M2.8 4.8V8H6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Replay</span>
        </button>
      ) : (
        <button
          type="button"
          className="intro-pause-btn"
          onClick={onTogglePause}
          aria-pressed={isPaused}
          aria-label={isPaused ? 'Resume introduction' : 'Pause introduction'}
        >
          {isPaused ? (
            <>
              <svg viewBox="0 0 16 16" fill="none" width="13" height="13" aria-hidden="true">
                <path d="M5 3.2L12.5 8L5 12.8V3.2Z" fill="currentColor" />
              </svg>
              <span>Resume</span>
            </>
          ) : (
            <>
              <svg viewBox="0 0 16 16" fill="none" width="13" height="13" aria-hidden="true">
                <rect x="4" y="3.2" width="2.8" height="9.6" rx="1" fill="currentColor" />
                <rect x="9.2" y="3.2" width="2.8" height="9.6" rx="1" fill="currentColor" />
              </svg>
              <span>Pause</span>
            </>
          )}
        </button>
      )}
    </footer>
  )
}

export default IntroControls
