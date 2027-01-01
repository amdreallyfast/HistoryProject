// "Macrobius, Saturnalia, 1.12.34": how a source is cited.
export function SourceName({ source, where }) {
  if (!source) return "Unknown source"
  return (
    <>
      {source.authors.length > 0 && `${source.authors.join(", ")}, `}
      {source.kind === "Object" ? source.title : <cite>{source.title}</cite>}
      {where && `, ${where}`}
    </>
  )
}
