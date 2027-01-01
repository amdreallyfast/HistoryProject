import { useSelector } from "react-redux";
import { roundFloat } from "../RoundFloat"
import { WhereHeading } from "../WhereHeading"

// The event's pin and region corners: a colored dot matching the globe (red pin, amber
// region corner), the coordinates, and what the point is.
export function DisplayEventRegion() {
  const { primaryLoc, regionBoundaries } = useSelector((state) => state.selectedEventReducer)
  if (!primaryLoc) return null

  const boundaries = regionBoundaries ?? []
  const rows = [
    { loc: primaryLoc, kind: "pin", dot: "bg-pin-primary" },
    ...boundaries.map((loc) => ({ loc, kind: "region", dot: "bg-pin-boundary" })),
  ]

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <WhereHeading primaryLoc={primaryLoc} />
        <span className="text-xs text-ink-faint">
          1 pin{boundaries.length > 0 ? ` · ${boundaries.length}-point region` : ""}
        </span>
      </div>
      <div className="flex max-h-40 flex-col gap-0.5 overflow-y-auto text-[13px] tabular-nums">
        {rows.map(({ loc, kind, dot }) => (
          <div key={loc.id} id={loc.id} data-testid="display-location-row" className="flex items-center gap-2.5 rounded-md px-2 py-1">
            <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
            <span>{`${roundFloat(loc.lat, 4)}, ${roundFloat(loc.long, 4)}`}</span>
            <span className="ml-auto text-[11px] text-ink-faint">{kind}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
