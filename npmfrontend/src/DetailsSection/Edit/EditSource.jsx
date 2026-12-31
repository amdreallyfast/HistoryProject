import { useDispatch, useSelector } from "react-redux"
import { editSourcesStateActions } from "../../AppState/stateSliceEditSources"
import { detailRestrictions } from "./detailRestrictions"
import { EditSourcePublicationTimeRange } from "./EditSourcePublicationTimeRange"
import { hasField, messagesIn } from "./editValidation"

// One source's card. `problems` are this source's only. Authors, ISBN and "where in source"
// can't be edited yet; they are kept as loaded.
export function EditSource({ editId, problems }) {
  const source = useSelector((state) => state.editSources[editId])
  const reduxDispatch = useDispatch()
  if (!source) return null // deleted; the parent is about to drop this card

  const title = source.title ?? ""
  const titleInvalid = hasField(problems, "title")

  return (
    <div data-testid="source-card" className={`card ${problems.length ? "card-invalid" : ""}`}>
      <div className="flex flex-row-reverse">
        <button type="button" className="btn-icon hover:bg-danger/25" aria-label="Delete source"
          onClick={() => reduxDispatch(editSourcesStateActions.deleteSource(editId))}>
          ✕
        </button>
      </div>

      <details className="w-full" open>
        {/* Rendered as text: a user-typed title must never be parsed as HTML. */}
        <summary className="cursor-pointer text-left text-sm font-semibold" data-testid="source-summary">
          {title || "<no title>"}
        </summary>

        <div className="mt-2 flex flex-col gap-1">
          <span className="text-xs text-ink-muted">Title</span>
          <textarea
            className={`field resize-y ${titleInvalid ? "field-invalid" : ""}`}
            aria-label="Source title"
            aria-invalid={titleInvalid}
            rows={2}
            maxLength={detailRestrictions.maxSourceTitleLength}
            placeholder={`Title (max ${detailRestrictions.maxSourceTitleLength})`}
            value={title}
            onChange={(e) => reduxDispatch(editSourcesStateActions.updateSourceTitle({ editId, title: e.target.value }))} />
          <span className="field-hint text-right">{title.length}/{detailRestrictions.maxSourceTitleLength}</span>
          {messagesIn(problems, "title").map((m) => <p key={m} className="field-error">{m}</p>)}
        </div>

        <EditSourcePublicationTimeRange editId={editId} source={source} problems={problems} />
      </details>
    </div>
  )
}
