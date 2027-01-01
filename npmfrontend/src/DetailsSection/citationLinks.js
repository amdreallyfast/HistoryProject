// The two ways an event is linked to a source (claudePlans/18), by the backend's CitationLink
// names. Only what supports an event is a reason to believe it.
export const supportedBy = "SupportedBy"
export const drawsOn = "DrawsOn"

// Only a source can draw on others, so elsewhere every link is support.
export const linkOf = (citation, eventIsCreationOfSource) =>
  (eventIsCreationOfSource && citation.link) || supportedBy
