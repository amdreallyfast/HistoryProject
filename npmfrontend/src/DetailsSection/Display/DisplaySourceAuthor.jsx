export function DisplaySourceAuthor({ author }) {
  return (
    <span className="text-ink-soft">{author?.name || "NA"}</span>
  )
}
