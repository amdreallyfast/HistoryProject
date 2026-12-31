import { convertTimeRangeToGregorianYearMonthDayString } from "../convertTimeRangeToString"

export function DisplaySourcePublicationTimeRange({ source }) {
  let timeString = "NA"
  if (source?.publicationTime?.earliestYear) {
    try {
      timeString = convertTimeRangeToGregorianYearMonthDayString(
        source.publicationTime.earliestYear,
        source.publicationTime.earliestMonth,
        source.publicationTime.earliestDay,
        source.publicationTime.latestYear,
        source.publicationTime.latestMonth,
        source.publicationTime.latestDay
      )
    }
    catch {
      timeString = "NA"
    }
  }

  return (
    <div>
      <span>Estimated date of writing: </span>
      <span className="text-ink-soft">{timeString}</span>
    </div>
  )
}
