import { useDispatch } from "react-redux"
import { cameraStateActions } from "../AppState/stateSliceCamera"

// "Where", as a button that centers the globe on the event's pin.
export function WhereHeading({ primaryLoc }) {
  const reduxDispatch = useDispatch()
  return (
    <h3 className="section-heading">
      <button
        type="button"
        data-testid="where-heading"
        title="Center the globe on the pin"
        className="group inline-flex items-center gap-1.5 rounded transition-colors hover:text-accent disabled:pointer-events-none"
        disabled={!primaryLoc}
        onClick={() => reduxDispatch(cameraStateActions.centerOn(primaryLoc))}
      >
        Where
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 opacity-60 group-hover:opacity-100" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <circle cx="8" cy="8" r="4.25" />
          <path d="M8 1v3M8 12v3M1 8h3M12 8h3" />
        </svg>
      </button>
    </h3>
  )
}
