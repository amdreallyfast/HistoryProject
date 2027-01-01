import { useRef } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { useOpenEvent } from "../../AppState/useOpenEvent"
import { useSourceSearch } from "../../api/useSourceSearch"
import { formatIsbn, isValidIsbn, normalizeIsbn } from "../../isbn/isbn"
import { detailRestrictions } from "./detailRestrictions"
import { hasField, messagesIn } from "./editValidation"

// ISBN and authors of the source that this event is the creation of (claudePlans/17).
export function EditSourceFields({ problems }) {
  const isbn = useSelector((state) => state.editEventReducer.isbn) ?? ""
  const noIsbnAvailable = useSelector((state) => state.editEventReducer.noIsbnAvailable)
  const authors = useSelector((state) => state.editEventReducer.sourceAuthors)
  const reduxDispatch = useDispatch()
  const authorInputRef = useRef()
  const isbnInvalid = hasField(problems, "isbn")

  // Order is kept as entered: it means something for authors, unlike for tags.
  const addTypedAuthor = () => {
    const name = authorInputRef.current.value.trim()
    if (!name) return false
    if (!authors.includes(name)) reduxDispatch(editEventStateActions.setSourceAuthors([...authors, name]))
    authorInputRef.current.value = ""
    return true
  }

  const onAuthorKeyDown = (e) => {
    // With nothing typed, Tab moves on as usual.
    if ((e.key === "Tab" || e.key === "Enter") && addTypedAuthor()) e.preventDefault()
  }

  return (
    <div className="mt-2 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="section-heading">ISBN</h3>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={noIsbnAvailable}
            onChange={(e) => reduxDispatch(editEventStateActions.setNoIsbnAvailable(e.target.checked))}
          />
          No ISBN available
        </label>
        {/* Hidden, not cleared: unchecking brings a typed ISBN back. It is left out on submit. */}
        {!noIsbnAvailable && <>
          <input
            data-testid="edit-isbn-input"
            type="text"
            className={`field ${isbnInvalid ? "field-invalid" : ""}`}
            aria-label="ISBN"
            aria-invalid={isbnInvalid}
            maxLength={detailRestrictions.maxTypedIsbnLength}
            placeholder="978-0-306-40615-7"
            value={isbn}
            onChange={(e) => reduxDispatch(editEventStateActions.setIsbn(e.target.value))}
            onBlur={() => reduxDispatch(editEventStateActions.setIsbn(formatIsbn(isbn)))}
          />
          <SameIsbn isbn={isbn} />
          {messagesIn(problems, "isbn").map((m) => <p key={m} className="field-error">{m}</p>)}
        </>}
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="section-heading">Authors</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {authors.map((name) => (
            <div key={name} data-testid="edit-source-author" className="chip group relative pr-5">
              <span>{name}</span>
              <button
                type="button"
                aria-label={`Remove author ${name}`}
                className="absolute right-1 top-1/2 flex size-4 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-[10px] leading-none text-ink opacity-0 hover:bg-danger hover:text-accent-ink focus:opacity-100 group-hover:opacity-100"
                onClick={() => reduxDispatch(editEventStateActions.setSourceAuthors(authors.filter((a) => a !== name)))}
              >
                ✕
              </button>
            </div>
          ))}
          <input
            ref={authorInputRef}
            type="text"
            className="field w-56 rounded-full px-3 py-1 text-xs"
            aria-label="Add author"
            maxLength={detailRestrictions.maxSourceAuthorLength}
            placeholder="Author (Tab or Enter to add)"
            onKeyDown={onAuthorKeyDown}
            onBlur={addTypedAuthor}
          />
        </div>
        <span className="field-hint">Leave empty if unknown.</span>
      </div>
    </div>
  )
}

// Points out sources already entered with this ISBN. Allowed, because two printings can share one.
function SameIsbn({ isbn }) {
  const eventId = useSelector((state) => state.editEventReducer.eventId)
  const { data, outdated } = useSourceSearch(isValidIsbn(isbn) ? normalizeIsbn(isbn) : null)
  const { openEvent, error } = useOpenEvent()
  const others = isValidIsbn(isbn) && !outdated ? (data ?? []).filter((s) => s.eventId !== eventId) : []

  return others.map((source) => (
    <div key={source.eventId} data-testid="same-isbn" role="status" className="card flex-row items-center justify-between text-xs text-ink-muted">
      <span className="min-w-0 break-words">A source with this ISBN already exists: <span className="text-ink">{source.title}</span></span>
      <button type="button" className="btn-quiet min-h-7 flex-none px-2 text-xs" onClick={() => openEvent(source.eventId)}>Open it</button>
      {error && <span className="field-error">{error}</span>}
    </div>
  ))
}
