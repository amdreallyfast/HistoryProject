import { useState } from "react"
import { twoDigits } from "../../dates/twoDigits"
import { isExactDate } from "./detailRestrictions"
import { hasField, messagesIn } from "./editValidation"

const PARTS = ["Year", "Month", "Day"]
const PLACEHOLDERS = { Year: "YYYY", Month: "MM", Day: "DD" }

// Date range editor shared by the event ("When") and each source ("Estimated date of
// writing"). Values and problems come from Redux; onChange(field, value) writes one field,
// e.g. ("latestMonth", "3").
//
// "Exact date" mode: a single date instead of a range. Persisted via the begin==end proxy (no
// boolean column): while on, every earliest field is mirrored into the matching latest field,
// so what is submitted has equal bounds. See isExactDate.
export function EditDateRange({ range, problems, onChange, testIdPrefix }) {
  // Opens in exact mode if the stored range is a single point. Local, not derived on every
  // render: a range whose ends happen to match while typing must not collapse into one row.
  const [exactDate, setExactDate] = useState(() => isExactDate(range))
  // The field being typed in, which shows the raw text. Every other month and day is shown with
  // two digits. Display only, so looking at or tabbing through a field never counts as an edit.
  const [typingField, setTypingField] = useState(null)

  const onPartChanged = (bound, part, value) => {
    setTypingField(`${bound}${part}`)
    onChange(`${bound}${part}`, value)
    if (exactDate) onChange(`latest${part}`, value)
  }

  // Turning it on copies the earliest date into the latest. Turning it off changes nothing:
  // both are already equal, and the user can now widen them.
  const onExactDateChanged = (e) => {
    setExactDate(e.target.checked)
    if (e.target.checked) PARTS.forEach((part) => onChange(`latest${part}`, range[`earliest${part}`] ?? ""))
  }

  const shownValue = (field, part) => {
    const value = range[field] ?? ""
    return part === "Year" || field === typingField ? value : twoDigits(value)
  }

  const renderBound = (bound, label) => (
    <div data-testid={`${testIdPrefix}-${bound}-subsection`}>
      <span className="mb-1 block text-xs text-ink-muted">{label}</span>
      <div className="grid grid-cols-3 gap-2">
        {PARTS.map((part) => {
          const field = `${bound}${part}`
          const invalid = hasField(problems, field)
          return (
            <input
              key={field}
              type="text"
              className={`field min-w-0 text-center ${invalid ? "field-invalid" : ""}`}
              aria-label={`${label} ${part.toLowerCase()}`}
              aria-invalid={invalid}
              value={shownValue(field, part)}
              placeholder={PLACEHOLDERS[part]}
              onChange={(e) => onPartChanged(bound, part, e.target.value)}
              onBlur={() => setTypingField(null)}
            />
          )
        })}
      </div>
      {messagesIn(problems, bound).map((m) => <p key={m} className="field-error mt-1">{m}</p>)}
    </div>
  )

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center justify-between">
        <span className="text-sm text-ink-muted">Exact date</span>
        <input
          data-testid={`${testIdPrefix}-exact-date-checkbox`}
          type="checkbox"
          checked={exactDate}
          onChange={onExactDateChanged}
          className="ml-2"
        />
      </label>
      <p className="text-xs text-ink-faint">Month and day are optional. BC years are negative.</p>
      {renderBound("earliest", exactDate ? "Date" : "Earliest possible")}
      {!exactDate && renderBound("latest", "Latest possible")}
    </div>
  )
}
