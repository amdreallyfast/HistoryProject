// A month or day as a date shows it: 3, "3" and "0003" → "03". Anything that isn't a whole
// number from 1 to 99 is returned as it was typed, so that an error shows what is wrong.
export function twoDigits(value) {
  const text = String(value ?? "").trim()
  if (!/^\d+$/.test(text)) return String(value ?? "")
  const n = Number(text)
  return n >= 1 && n <= 99 ? String(n).padStart(2, "0") : text
}
