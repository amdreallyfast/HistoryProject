import { useDispatch, useSelector } from "react-redux"
import { editSourcesStateActions } from "../../AppState/stateSliceEditSources"
import { convertTimeToGregorianYearMonthDayString } from "../convertTimeRangeToString"
import { EditDateRange } from "./EditDateRange"

const SETTERS = {
  earliestYear: editSourcesStateActions.updateSourcePubDateEarliestYear,
  earliestMonth: editSourcesStateActions.updateSourcePubDateEarliestMonth,
  earliestDay: editSourcesStateActions.updateSourcePubDateEarliestDay,
  latestYear: editSourcesStateActions.updateSourcePubDateLatestYear,
  latestMonth: editSourcesStateActions.updateSourcePubDateLatestMonth,
  latestDay: editSourcesStateActions.updateSourcePubDateLatestDay,
}

export function EditSourcePublicationTimeRange({ editId, source, problems }) {
  const eventTime = useSelector((state) => state.editEventReducer.eventTime)
  const reduxDispatch = useDispatch()
  const pt = source.publicationTime

  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {/* Many sources predate any formal publishing, so "publication date" is a misnomer. */}
      <span className="text-xs text-ink-muted">Estimated date of writing</span>
      <span className="field-hint">Publication date is close enough, if available.</span>

      <EditDateRange
        range={pt}
        problems={problems}
        onChange={(field, value) => reduxDispatch(SETTERS[field]({ editId, value }))}
        yearPlaceholder="YYYY"
        testIdPrefix="source"
      />

      {/* Names both dates: "the event's earliest date" alone was read as this source's own
          (reported 2026-12-16). "event's" is bold so it stands apart from the source's dates. */}
      {problems.some((p) => p.slot === "beforeEvent") && (
        <p data-testid="source-before-event-error" className="field-error">
          {`This source's latest date (${convertTimeToGregorianYearMonthDayString(pt.latestYear, pt.latestMonth, pt.latestDay)}) is before the `}
          <strong>{"event's"}</strong>
          {` earliest date (${convertTimeToGregorianYearMonthDayString(
            eventTime.earliestYear, eventTime.earliestMonth, eventTime.earliestDay)}, in "When" above). A source can't be written before the event happened.`}
        </p>
      )}
    </div>
  )
}
