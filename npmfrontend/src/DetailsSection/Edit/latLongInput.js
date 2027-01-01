// Reading a typed latitude or longitude (decimal degrees; positive = north/east).

// Stricter than Number(), which accepts "" (as 0), "0x10" and "1e1".
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/

// Returns null for anything that isn't a plain decimal number.
export function parseDegrees(text) {
  // Web pages (Wikipedia included) often print negatives with a real minus sign, U+2212.
  const plain = text.trim().replace("\u2212", "-")
  return DECIMAL.test(plain) ? Number(plain) : null
}

const inRange = (degrees, max) => degrees !== null && Math.abs(degrees) <= max

// Returns { lat, long, latError, longError }; an error is null when its value is usable.
export function parseLatLong(latText, longText) {
  const lat = parseDegrees(latText)
  const long = parseDegrees(longText)
  return {
    lat,
    long,
    latError: inRange(lat, 90) ? null : "Latitude must be a number from -90 to 90.",
    longError: inRange(long, 180) ? null : "Longitude must be a number from -180 to 180.",
  }
}
