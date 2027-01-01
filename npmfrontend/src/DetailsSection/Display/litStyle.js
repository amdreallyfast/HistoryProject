import { LINK_STYLES } from "../../AppState/eventLinks"

// Marks a card whose link line is selected, in the color of that line. `kind` null: not marked.
export function litStyle(kind) {
  if (!kind) return undefined
  const { color } = LINK_STYLES[kind]
  return { boxShadow: `inset 0 0 0 1.5px ${color}`, backgroundColor: `${color}2e` }
}
