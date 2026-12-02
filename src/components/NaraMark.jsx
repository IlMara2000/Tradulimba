const NaraMarkIcon = ({ className = '' }) => (
  <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <rect x="12" y="20" width="40" height="26" rx="10" fill="var(--paper)" />
    <path d="M24 46 32 46 28.8 55.6Z" fill="var(--paper)" />
    <path d="M32 11c1.6 5.4 4.4 8.2 9 8.6-4.6.4-7.4 3.2-9 8.6-1-5.4-3.8-8.2-9-8.6 4.6-.4 7.4-3.2 9-8.6Z" fill="var(--yellow)" />
  </svg>
)

export default function NaraMark({ compact = false, word = false }) {
  return (
    <span className={`nara-mark${compact ? ' nara-mark--compact' : ''}${word ? ' nara-mark--word' : ''}`}>
      <NaraMarkIcon className="nara-mark__icon" />
      {word ? <span className="nara-mark__word">TraduLimba</span> : null}
    </span>
  )
}
