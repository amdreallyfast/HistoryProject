import { DisplaySourceAuthor } from "./DisplaySourceAuthor"
import { DisplaySourcePublicationTimeRange } from "./DisplaySourcePublicationTimeRange"

// A source typed in before sources were events of their own (claudePlans/17).
export function DisplayEventSource({ source }) {
  return (
    <div className="card text-xs text-ink-muted">
      <div className="text-sm font-semibold text-ink">{source.title || "NA"}</div>
      <div className="text-ink-faint">Not linked to a source event</div>

      <div>
        <span>Authors: </span>
        {source.authors?.length > 0
          ? source.authors.map((author, index) => (
              <span key={index}>
                <DisplaySourceAuthor author={author} />
                {index < source.authors.length - 1 && ", "}
              </span>
            ))
          : <span className="text-ink-soft">NA</span>
        }
      </div>

      <DisplaySourcePublicationTimeRange source={source} />

      <div>
        <span>Where in source: </span>
        <span className="text-ink-soft">{source.whereInSource || "NA"}</span>
      </div>

      {source.isbn && (
        <div>
          <span>ISBN: </span>
          <span className="text-ink-soft">{source.isbn}</span>
        </div>
      )}
    </div>
  )
}
