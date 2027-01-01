// The kinds of source (claudePlans/18), by the backend's SourceKind names.
export const sourceKinds = {
  Modern: { label: "Modern work", madeBy: "Publication of", example: "A Companion to Julius Caesar", checkAt: "Library record or DOI" },
  Ancient: { label: "Ancient text", madeBy: "Writing of", example: "Saturnalia", checkAt: "Library and shelfmark of a manuscript" },
  Object: { label: "Object", madeBy: "Creation of", example: "Denarius with Caesar's portrait", checkAt: "Museum and catalog number" },
}

export const sourceTag = "source"

// The standard title of the event in which a source was made: 'Writing of "Saturnalia"'.
export const suggestedEventTitle = (kind, sourceTitle) =>
  sourceTitle?.trim() ? `${(sourceKinds[kind] ?? sourceKinds.Modern).madeBy} "${sourceTitle.trim()}"` : ""

const standardTitle = new RegExp(`^(?:${Object.values(sourceKinds).map((k) => k.madeBy).join("|")}) "(.+)"$`)

// The source's title out of its event's title, which is all that older drafts have.
export const sourceTitleFromEventTitle = (title) => title?.trim().match(standardTitle)?.[1] ?? title ?? null
