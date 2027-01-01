import { useState } from "react"
import { useSelector } from "react-redux"
import { sourceLinkId, supportLink } from "../../AppState/eventLinks"
import { selectHighlightedLinkIds } from "../../AppState/stateSliceLinks"
import { formatYearRange } from "../../AppState/useLoadedEvents"
import { useSupport } from "../../api/useSupport"
import { formatIsbn } from "../../isbn/isbn"
import { sortByTitle } from "../sortByTitle"
import { SourceName } from "../SourceName"
import { sourceKinds } from "../sourceKinds"
import { CheckIt } from "./CheckIt"
import { litStyle } from "./litStyle"

// One step of "Why trust this?" (claudePlans/18): a source that opens to show what supports it in
// turn, down to something anyone can check. `eventId` is the event at the
// top, `support` what the outermost one loaded, and `above` the sources it is inside of.
export function SupportingSource({ eventId, citation, openEvent, support, above = [] }) {
  const [open, setOpen] = useState(false)
  const { sourceEventId, source, whereInSource } = citation
  const lit = useSelector(selectHighlightedLinkIds).has(sourceLinkId(supportLink, sourceEventId, above.at(-1) ?? eventId))
  const query = useSupport(open && source && !support ? sourceEventId : null)
  const all = support ?? query.data
  const supportedBy = all?.[sourceEventId]?.supportedBy
  // The server refuses circles, but two people submitting at once could still make one.
  const next = sortByTitle(
    supportedBy?.filter((s) => all[s.sourceEventId] && ![...above, sourceEventId].includes(s.sourceEventId)) ?? [],
    (s) => all[s.sourceEventId].source)

  return (
    <div data-lit={lit} style={litStyle(lit ? supportLink : null)} className={`card gap-0 p-0 text-xs text-ink-muted ${above.length % 2 ? "bg-white/[0.07]" : ""}`}>
      <button data-testid="cited-source" aria-expanded={open} disabled={!source} onClick={() => setOpen(!open)}
        className="flex w-full items-start gap-2 rounded-[10px] p-3 text-left hover:bg-white/[0.05]">
        <span aria-hidden="true" className="w-3 flex-none text-sm text-accent">{open ? "▾" : "▸"}</span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="break-words text-sm font-semibold text-accent"><SourceName source={source} where={whereInSource} /></span>
          {source && <span>{[sourceKinds[source.kind]?.label, formatYearRange(source.eventTime)].filter(Boolean).join(" · ")}</span>}
        </span>
      </button>

      {open && source && (
        <div data-testid="cited-source-support" className="flex flex-col gap-2 pb-3 pl-8 pr-3">
          {query.isError ? (
            <div role="alert" className="flex items-center gap-2 text-danger-soft">
              Couldn&apos;t load what supports it.
              <button className="btn-quiet min-h-7 px-2 text-xs" onClick={() => query.refetch()}>Try again</button>
            </div>
          ) : !supportedBy ? <span>Loading…</span> : (
            <>
              {next.length > 0 && <span className="text-ink-soft">Its dates are supported by</span>}
              {next.map((s) => (
                <SupportingSource key={s.sourceEventId} eventId={eventId} openEvent={openEvent} support={all} above={[...above, sourceEventId]}
                  citation={{ ...s, source: all[s.sourceEventId].source }} />
              ))}
              {next.length === 0 && source.kind !== "Modern" && <span>No source supports its dates yet.</span>}
            </>
          )}
          <CheckIt isbn={formatIsbn(source.isbn)} checkAt={source.checkAt} />
          <button className="self-start text-accent underline" onClick={() => openEvent(sourceEventId)}>Open its page</button>
        </div>
      )}
    </div>
  )
}
