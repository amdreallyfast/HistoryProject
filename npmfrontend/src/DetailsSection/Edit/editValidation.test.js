import { describe, expect, it } from "vitest"
import { dateRangeProblems, hasField, messagesIn, validateEdit } from "./editValidation"

const range = (eY, eM, eD, lY, lM, lD) => ({
  earliestYear: eY, earliestMonth: eM, earliestDay: eD, latestYear: lY, latestMonth: lM, latestDay: lD,
})
const cite = (sourceEventId, year) => ({ sourceEventId, whereInSource: "", source: { title: "Chronicle", authors: [], eventTime: range(year, null, null, year, null, null) } })
const goodEvent = {
  title: "Hastings", tags: ["battle"], summary: "A battle.",
  eventTime: range("1066", "10", "14", "1066", "10", "15"),
  primaryLoc: { lat: 50.9, long: 0.5 }, regionValid: true,
}
const check = (event = {}, citations = [cite("a", "1070")]) => validateEdit({ ...goodEvent, ...event, citations })

const modern = { eventIsCreationOfSource: true, checkAt: "Library", sourceTitle: "Lives", sourceKind: "Modern" }

describe("validateEdit", () => {
  it("finds nothing wrong with a complete event", () => {
    expect(check()).toEqual([])
  })
  it.each([
    ["title", { title: "  " }, "header"],
    ["title", { title: null }, "header"],
    ["tags", { tags: [] }, "header"],
    ["summary", { summary: "" }, "summary"],
    ["primaryLoc", { primaryLoc: null }, "region"],
    ["primaryLoc", { primaryLoc: { lat: null, long: 1 } }, "region"],
    ["region", { regionValid: false }, "region"],
    ["earliestYear", { eventTime: range("", null, null, "1066", null, null) }, "time"],
  ])("reports %s for %o in its section", (field, event, section) => {
    const problems = check(event)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ section, fields: [field] })
  })
  it("accepts a pin at latitude and longitude 0", () => {
    expect(check({ primaryLoc: { lat: 0, long: 0 } })).toEqual([])
  })
  it("requires at least one source", () => {
    expect(check({}, [])).toMatchObject([{ section: "sources", message: "Must have at least one source" }])
  })
  it("lets the creation of a source stand without a source", () => {
    expect(check({ ...modern, isbn: "9780306406157" }, [])).toEqual([])
  })
  it.each([
    [{ isbn: null }, 1],
    [{ isbn: " " }, 1],
    [{ isbn: "9780306406158" }, 1],
    [{ isbn: "9780306406158", noIsbnAvailable: true }, 0],
    [{ isbn: null, noIsbnAvailable: true }, 0],
    [{ isbn: "978-0-306-40615-7" }, 0],
  ])("checks the ISBN of a source: %o", (event, count) => {
    const problems = check({ ...modern, ...event })
    expect(problems).toHaveLength(count)
    if (count) expect(problems[0]).toMatchObject({ section: "type", fields: ["isbn"] })
  })
  it("asks for the title and kind of a source, and for an ISBN only on a modern work", () => {
    expect(check({ ...modern, sourceTitle: " ", sourceKind: null }).map((p) => p.slot)).toEqual(["sourceKind", "sourceTitle"])
    expect(check({ ...modern, sourceKind: "Ancient", isbn: "nonsense" })).toEqual([])
  })
  it("ignores the ISBN of an event that isn't a source", () => {
    expect(check({ eventIsCreationOfSource: false, isbn: "nonsense" })).toEqual([])
  })
  it("ties a source's problem to that source", () => {
    expect(check({}, [cite("a", "1070"), cite("b", "1050"), { sourceEventId: "c", source: null }]))
      .toMatchObject([{ section: "sources", sourceId: "b", slot: "beforeEvent" }, { sourceId: "c", slot: "missing" }])
  })
  it("checks a source's dates by link: older for what it draws on, newer for what supports it", () => {
    const linked = (link, source, more = {}) => check({ ...modern, noIsbnAvailable: true }, [{ ...source, link, ...more }]).map((p) => p.slot)
    expect(linked("DrawsOn", cite("a", "1050"))).toEqual([])
    expect(linked("SupportedBy", cite("a", "1050"))).toEqual(["beforeEvent"])
    expect(linked("DrawsOn", cite("a", "1990"))).toEqual(["afterWork"])
    expect(linked("SupportedBy", cite("a", "1990"))).toEqual([])
    expect(linked("SupportedBy", cite("a", "1990"), { circle: "round" })).toEqual(["circle"])
    expect(linked("DrawsOn", cite("a", "1050"), { circle: "round" })).toEqual([])
  })
  it.each([
    [{ sourceKind: "Modern", noIsbnAvailable: true }, [], 1],
    [{ sourceKind: "Modern", isbn: "9780306406157" }, [], 0],
    [{ sourceKind: "Object" }, ["SupportedBy"], 1],
    [{ sourceKind: "Ancient" }, [], 1],
    [{ sourceKind: "Ancient" }, ["DrawsOn"], 1],
    [{ sourceKind: "Ancient" }, ["SupportedBy"], 0],
  ])("needs a source to end somewhere: %o %o", (event, links, count) => {
    const problems = check({ ...modern, checkAt: " ", ...event }, links.map((link) => ({ ...cite("a", "1066"), link })))
    expect(problems.filter((p) => p.slot === "checkAt")).toHaveLength(count)
  })
})

describe("dateRangeProblems", () => {
  it("accepts partial, BC and numeric dates", () => {
    expect(dateRangeProblems(range("-500", null, "", "-400", "2", "3"))).toEqual([])
    expect(dateRangeProblems(range(100, 1, 1, 200, 12, 31))).toEqual([])
  })
  it.each(["abc", "10.5", "1e3"])("rejects year '%s'", (year) => {
    expect(hasField(dateRangeProblems(range(year, null, null, "2000", null, null)), "earliestYear")).toBe(true)
  })
  it.each([["latestMonth", "0"], ["latestMonth", "13"], ["latestMonth", "x"], ["latestDay", "32"], ["latestDay", "1.5"]])(
    "rejects %s = %s", (field, value) => {
      const problems = dateRangeProblems({ ...range("1", null, null, "2", null, null), [field]: value })
      expect(problems).toMatchObject([{ slot: "latest", fields: [field] }])
    })
  it("reports every bad part, not just the first", () => {
    expect(dateRangeProblems(range("1", "13", "40", "2", null, null)).map((p) => p.fields[0])).toEqual(["earliestMonth", "earliestDay"])
  })
  it("marks the latest date when the range is inverted", () => {
    const problems = dateRangeProblems(range("200", null, null, "100", null, null))
    expect(messagesIn(problems, "latest")).toEqual(["Latest date cannot be earlier than earliest date"])
    expect(hasField(problems, "latestYear")).toBe(true)
    expect(hasField(problems, "earliestYear")).toBe(false)
  })
  it("counts a problem shared by both bounds once (exact date mode)", () => {
    const problems = dateRangeProblems(range("1066", "13", null, "1066", "13", null))
    expect(problems).toHaveLength(1)
    expect(problems[0].fields).toEqual(["earliestMonth", "latestMonth"])
  })
})
