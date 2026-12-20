
import { useEffect, useRef, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { detailRestrictions } from "./detailRestrictions"

export function EditEventHeader() {
  const editState = useSelector((state) => state.editEventReducer)
  const reduxDispatch = useDispatch()

  const titleInputRef = useRef()
  const tagsInputRef = useRef()
  const [error, setError] = useState(null)

  // Populate title input and run validation when edit state loads
  useEffect(() => {
    if (titleInputRef.current && editState.title) {
      titleInputRef.current.value = editState.title
    }
    isComplete(editState.title, editState.tags)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run on every render and reset in-progress edits
  }, [editState.title])

  // Validation function
  const isComplete = (title, tags) => {
    if (!title || title.trim() === "") {
      setError("Missing required value: 'Title'")
      return false
    }
    if (!tags || tags.length === 0) {
      setError("Must have at least one tag")
      return false
    }
    setError(null)
    return true
  }

  // Determine border color based on validation state
  const getBorderClass = () => {
    if (error) {
      return "edit-section-invalid"
    } else {
      return ""
    }
  }

  const onTitleChanged = (e) => {
    let titleValue = e.target.value
    reduxDispatch(editEventStateActions.setTitle(titleValue))
    isComplete(titleValue, editState.tags)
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

  useEffect(() => {
    isComplete(titleInputRef?.current?.value, editState.tags)
  }, [editState.tags])

  return (
    <div className={`edit-section ${getBorderClass()}`}>
      {/* Title */}
      <input ref={titleInputRef} data-testid="edit-event-title-input" className="field font-display text-xl font-semibold" type="text" maxLength={detailRestrictions.maxTitleLength} placeholder="Title" onChange={onTitleChanged} />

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
        <input ref={tagsInputRef} id="tagsInput" className="field w-44 rounded-full px-3 py-1 text-xs" type="text" maxLength={detailRestrictions.maxTagLength} placeholder="Tag (Tab or Enter to add)" data-testid="edit-tag-input" onKeyDown={(e) => tagTextCapture(e)} />
      </div>

      {/* Error display */}
      {error && <p className="field-error">{error}</p>}
    </div>
  )
}
