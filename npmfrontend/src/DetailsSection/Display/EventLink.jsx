// One line of a list of events; clicking shows that event.
export function EventLink({ testId, disabled, onClick, aside, children }) {
  return (
    <button data-testid={testId} title="Show this event" disabled={disabled} onClick={onClick}
      className="card w-full flex-row items-baseline justify-between gap-3 py-2 text-left text-xs text-ink-muted hover:bg-white/[0.08]">
      <span className="min-w-0 break-words text-[13px] font-semibold text-accent">{children}</span>
      {aside && <span className="flex-none">{aside}</span>}
    </button>
  )
}
