import { twoDigits } from "../dates/twoDigits"



export function convertToTimeSinceFoundingOfRome(y, m, d) {
  // "pivot" date == origin (zero point) of calendar
  let py = -753
  let pm = 4
  let pd = 21

  if (y && m && d) {
    let yDiff = py - y
    let mDiff = pm - m
    let dDiff = pd - d
    if (yDiff < -1) {
      return `${Math.abs(yDiff)}y, ${Math.abs(mDiff)}m, ${Math.abs(dDiff)}d before the founding of Rome`
    }
    else if (yDiff > 1) {
      return `${Math.abs(yDiff)}y, ${Math.abs(mDiff)}m, ${Math.abs(dDiff)}d after the founding of Rome`
    }
    else if (mDiff < -1) {
      return `${Math.abs(mDiff)}m, ${Math.abs(dDiff)}d before the founding of Rome`
    }
    else if (mDiff > 1) {
      return `${Math.abs(mDiff)}m, ${Math.abs(dDiff)}d after the founding of Rome`
    }
    else if (dDiff < -1) {
      return `${Math.abs(dDiff)}d before the founding of Rome`
    }
    else if (dDiff > 1) {
      return `${Math.abs(dDiff)}d after the founding of Rome`
    }
    else {
      return `day of the founding of Rome`
    }
  }
  else if (y && m) {
    let yDiff = py - y
    let mDiff = pm - m
    if (yDiff < -1) {
      return `${Math.abs(yDiff)}y, ${Math.abs(mDiff)}m before the founding of Rome`
    }
    else if (yDiff > 1) {
      return `${Math.abs(yDiff)}y, ${Math.abs(mDiff)}m after the founding of Rome`
    }
    else if (mDiff < -1) {
      return `${Math.abs(mDiff)}m before the founding of Rome`
    }
    else if (mDiff > 1) {
      return `${Math.abs(mDiff)}m after the founding of Rome`
    }
    else {
      return `month of the founding of Rome`
    }
  }
  else if (y) {
    let yDiff = py - y
    if (yDiff < -1) {
      return `${Math.abs(yDiff)}y before the founding of Rome`
    }
    else if (yDiff > 1) {
      return `${Math.abs(yDiff)}y after the founding of Rome`
    }
    else {
      return `year of the founding of Rome`
    }
  }
  else {
    throw new Error("couldn't convert to time since Rome's founding")
  }
}

//   let reactElements = editSources.sources?.map((s) => (
//     <div className="m-1 border-2 border-grey-600" key={s.title + s.details}>
//       <p>{s.title}</p>
//       {s.details ? <p>{s.details}</p> : null}
//       {s.authors.join(", ")}
//       {convertTimeRangeToGregorianYearMonthDay(
//         s.publicationLowerBoundYear,
//         s.publicationLowerBoundMonth,
//         s.publicationLowerBoundDay,
//         s.publicationUpperBoundYear,
//         s.publicationUpperBoundMonth,
//         s.publicationUpperBoundDay)
//       }
//     </div>
//   ))
export function convertTimeRangeToGregorianYearMonthDayString(earliestYear, earliestMonth, earliestDay, latestYear, latestMonth, latestDay) {
  if (earliestYear == latestYear && earliestMonth == latestMonth && earliestDay == latestDay) {
    // An exact date (begin == end) is shown plainly, as provided — no "(exact)" suffix.
    return convertTimeToGregorianYearMonthDayString(earliestYear, earliestMonth, earliestDay)
  }

  let earliestString = convertTimeToGregorianYearMonthDayString(earliestYear, earliestMonth, earliestDay)
  let latestString = convertTimeToGregorianYearMonthDayString(latestYear, latestMonth, latestDay)
  return `between '${earliestString}' and '${latestString}'`
}

export function convertTimeToGregorianYearMonthDayString(y, m, d) {
  let suffix = y < 0 ? "BC" : "AD"
  // "BC" already says the year is negative: -100 → "100 BC". Only the editor's boxes show the minus.
  const year = String(y ?? "").trim().replace(/^-/, "")

  if (y && m && d) {
    return `${year}/${twoDigits(m)}/${twoDigits(d)} ${suffix}`
  }
  else if (y && m) {
    return `${year}/${twoDigits(m)} ${suffix}`
  }
  else if (y) {
    return `${year} ${suffix}`
  }
  else {
    throw new Error("couldn't convert to Gregorian time")
  }
}

//??use somewhere maybe??
// Source:
//  Note: I combined the solutions.
//  https://www.sitepoint.com/convert-numbers-to-ordinals-javascript/
//  https://stackoverflow.com/questions/13627308/add-st-nd-rd-and-th-ordinal-suffix-to-a-number
export function toOrdinalString(n) {
  if (n % 10 == 1 && n % 100 != 11) {
    return n + 'st';
  }
  else if (n % 10 == 2 && n % 100 != 12) {
    return n + 'nd';
  }
  else if (n % 10 == 3 && n % 100 != 13) {
    return n + 'rd';
  }

  return n + "th";
}