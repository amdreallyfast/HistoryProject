// Why `sourceEventId` can't support `eventId`: it is itself supported by it, directly or not. Null
// if it isn't. `support` is from getSupport(sourceEventId). Same wording as Citations.cs.
export function supportCircle(support, sourceEventId, eventId) {
  if (!support[eventId]) return null
  // Breadth first, so this is the shortest way round.
  const paths = { [sourceEventId]: [sourceEventId] }
  const queue = [sourceEventId]
  while (queue.length && !paths[eventId]) {
    const at = queue.shift()
    for (const next of support[at].supportedBy.map((s) => s.sourceEventId)) {
      if (paths[next] || !support[next]) continue
      paths[next] = [...paths[at], next]
      queue.push(next)
    }
  }
  if (!paths[eventId]) return null
  const [first, ...rest] = paths[eventId].map((id) => support[id].source.title)
  return `This goes in a circle. ${first} is supported by ${rest.join(", which is supported by ")}, so it can't support it in return.`
}
