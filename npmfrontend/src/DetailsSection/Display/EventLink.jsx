import { litStyle } from "./litStyle"

// One line of a list of events; clicking shows that event. `litAs`: the kind of selected link line
// it belongs to, if any.
export function EventLink({ testId, litAs, disabled, onClick, aside, children }) {
  return (
    <button data-testid={testId} data-lit={Boolean(litAs)} style={litStyle(litAs)} title="Show this event" disabled={disabled} onClick={onClick}
      className="card w-full flex-row items-baseline justify-between gap-3 py-2 text-left text-xs text-ink-muted hover:bg-white/[0.08]">
      <span className="min-w-0 break-words text-[13px] font-semibold text-accent">{children}</span>
      {aside && <span className="flex-none">{aside}</span>}
    </button>
  )
}
