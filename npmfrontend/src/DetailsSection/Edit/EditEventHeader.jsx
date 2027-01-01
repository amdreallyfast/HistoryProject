
import { useRef } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { sourceKinds, suggestedEventTitle } from "../sourceKinds"
import { detailRestrictions } from "./detailRestrictions"
import { hasField, selectEditProblems } from "./editValidation"

export function EditEventHeader() {
  const editState = useSelector((state) => state.editEventReducer)
  const isSource = editState.eventIsCreationOfSource
  const reduxDispatch = useDispatch()

  const tagsInputRef = useRef()
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "header")
  const titleInvalid = hasField(problems, "title")
  const tagsInvalid = hasField(problems, "tags")

  const onTitleChanged = (e) => {
    reduxDispatch(editEventStateActions.setTitle(e.target.value))
  }

  // Tab or Enter adds the typed tag and keeps focus on this input, for rapid entry of
  // several tags in a row. With nothing typed, Tab falls through to normal focus movement.
  const tagTextCapture = (e) => {
    if (e.key !== "Tab" && e.key !== "Enter") return
    let tagValue = tagsInputRef?.current.value?.trim()
    if (!tagValue) return

    // Stay on this input (Tab would advance; Enter could submit a form).
    e.preventDefault()

    // Take unique combination.
    // Note: Make a copy before working with the existing state.
    let tags = [...(editState.tags ?? []), tagValue]
    tags = [...new Set(tags)]
    tags.sort()
    reduxDispatch(editEventStateActions.setTags(tags))

    e.target.value = ""
    e.target.focus()
  }

  // Hovering a tag shows an "X" that removes it immediately (no confirmation).
  const onRemoveTagClicked = (tag) => {
    reduxDispatch(editEventStateActions.setTags((editState.tags ?? []).filter((t) => t !== tag)))
    tagsInputRef.current?.focus()
  }

  return (
    <div className={`edit-section ${problems.length ? "edit-section-invalid" : ""}`}>
      {/* Title */}
      {isSource && <h3 className="section-heading">Event title, suggested from the source title</h3>}
      <input data-testid="edit-event-title-input" className={`field font-display text-xl font-semibold ${titleInvalid ? "field-invalid" : ""}`} aria-invalid={titleInvalid} type="text" value={editState.title ?? ""} maxLength={detailRestrictions.maxTitleLength} placeholder={isSource ? suggestedEventTitle(editState.sourceKind, sourceKinds[editState.sourceKind]?.example) || "Title" : "Title"} aria-label={isSource ? "Event title" : "Title"} onChange={onTitleChanged} />

      {/* Tags */}
      <div className="flex flex-wrap items-center gap-1.5">
        {editState.tags?.map((t) => (
          <div key={t} data-testid="edit-tag" className="chip group relative pr-5">
            <span data-testid="edit-tag-text">{t}</span>
            <button
              type="button"
              data-testid="remove-tag-button"
              aria-label={`Remove tag ${t}`}
              className="absolute right-1 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-[10px] leading-none text-ink opacity-0 hover:bg-danger hover:text-accent-ink focus:opacity-100 group-hover:opacity-100"
              onClick={() => onRemoveTagClicked(t)}
            >
              ✕
            </button>
          </div>
        ))}
        <input ref={tagsInputRef} id="tagsInput" className={`field w-44 rounded-full px-3 py-1 text-xs ${tagsInvalid ? "field-invalid" : ""}`} aria-invalid={tagsInvalid} type="text" maxLength={detailRestrictions.maxTagLength} placeholder="Tag (Tab or Enter to add)" data-testid="edit-tag-input" onKeyDown={(e) => tagTextCapture(e)} />
      </div>

      {/* Error display */}
      {problems.map((p) => <p key={p.slot} className="field-error">{p.message}</p>)}
    </div>
  )
}
