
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
      return "border-red-500 border-opacity-80 border-2"
    } else {
      return "border-green-600 border-opacity-80 border-2"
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
    <div className={`flex flex-col m-1 rounded-md ${getBorderClass()}`}>
      {/* Title */}
      <input ref={titleInputRef} data-testid="edit-event-title-input" className="m-1 text-black text-2xl text-left" type="text" maxLength={detailRestrictions.maxTitleLength} placeholder="Title" onChange={onTitleChanged} />

      {/* Tags */}
      <div className="flex flex-row items-start m-1 overflow-auto flex-wrap">
        {editState.tags?.map((t) => (
          <div key={t} data-testid="edit-tag" className="group relative mt-1 mr-1 border-2 border-gray-600 pl-1 pr-4">
            <span data-testid="edit-tag-text">{t}</span>
            <button
              type="button"
              data-testid="remove-tag-button"
              aria-label={`Remove tag ${t}`}
              className="absolute top-0 right-0 w-4 h-4 flex items-center justify-center text-xs leading-none text-white bg-gray-600 hover:bg-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100"
              onClick={() => onRemoveTagClicked(t)}
            >
              ✕
            </button>
          </div>
        ))}
        <input ref={tagsInputRef} id="tagsInput" className="mt-1 mr-1 text-black text-left" type="text" maxLength={detailRestrictions.maxTagLength} placeholder="Tag (Tab or Enter to add)" data-testid="edit-tag-input" onKeyDown={(e) => tagTextCapture(e)} />
      </div>

      {/* Error display */}
      <label className="text-red-500 text-sm m-1 block text-left">{error}</label>
    </div>
  )
}
