import { formatSavedTime } from "../formatSavedTime"
import { EditorPrompt } from "./EditorPrompt"

// Asks before a save overwrites a different draft, since there is only room for one.
export function ReplaceDraftPrompt({ drafts }) {
  const { conflict } = drafts
  if (!conflict) return null

  return (
    <EditorPrompt
      testId="replace-draft-prompt"
      title="Replace your saved draft?"
      text={`You can keep one draft, and you already have "${conflict.Title || "Untitled"}", saved ${formatSavedTime(conflict.SavedAt)}. Replacing it can't be undone.`}
      error={drafts.error}
      safeLabel="Keep the old draft"
      onSafe={drafts.keepOld}
      disabled={drafts.saving}
    >
      <button className="btn-danger" onClick={drafts.replace} disabled={drafts.saving}>
        {drafts.saving ? "Saving…" : "Replace"}
      </button>
    </EditorPrompt>
  )
}
