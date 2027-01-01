// What the user can edit about an event's sources, as text to compare. A blank "where in
// source" loads as "" and is null in a draft, which is no difference.
export const citationsKey = (citations) =>
  JSON.stringify(citations.map((c) => [c.sourceEventId, c.link, c.whereInSource || null]))
