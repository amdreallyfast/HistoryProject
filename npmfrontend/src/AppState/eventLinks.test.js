import { describe, expect, it } from "vitest"
import { buildLinks, eventsOnTagLine, highlightForLink, highlightedEventIds, highlightedLinks } from "./eventLinks"

const ev = (eventId, year, tags = [], more = {}) => ({
  eventId, title: more.title ?? eventId, tags, citations: [],
  eventTime: year === null ? {} : { earliestYear: String(year), latestYear: String(year) }, ...more,
})
const cite = (sourceEventId, link = "SupportedBy") => ({ sourceEventId, link })
const pairs = (links) => links.map((l) => `${l.from}>${l.to}`)

describe("tag lines", () => {
  it("joins events with the same tag in time order, BC before AD", () => {
    const events = [ev("book", 2006, ["JC"]), ev("death", -44, ["JC"]), ev("birth", -100, ["JC"]), ev("x", 5), ev("y", 6), ev("z", 7)]
    expect(pairs(buildLinks(events))).toEqual(["birth>death", "death>book"])
  })
  it("uses months, and orders events with equal dates by title", () => {
    const month = (id, m, title) => ev(id, -44, ["JC"], { title, eventTime: { earliestYear: "-44", earliestMonth: m, latestYear: "-44", latestMonth: m } })
    const events = [month("c", "3", "Ides"), month("b", "2", "Zeta"), month("a", "2", "Alpha")]
    expect(eventsOnTagLine(events, "JC").map((e) => e.eventId)).toEqual(["a", "b", "c"])
    expect(eventsOnTagLine([...events].reverse(), "JC").map((e) => e.eventId)).toEqual(["a", "b", "c"])
  })
  it("leaves out events without a date, and writings when asked to", () => {
    const events = [ev("a", 1, ["T"]), ev("b", null, ["T"]), ev("c", 3, ["T"], { eventIsCreationOfSource: true }), ev("d", 4, ["T"])]
    expect(eventsOnTagLine(events, "T").map((e) => e.eventId)).toEqual(["a", "c", "d"])
    expect(eventsOnTagLine(events, "T", { writingsOnTagLines: false }).map((e) => e.eventId)).toEqual(["a", "d"])
  })
  it("is quiet for a tag on more than half of the events, and for 'source'", () => {
    const events = [ev("a", 1, ["Rome", "JC", "source"]), ev("b", 2, ["Rome", "JC", "source"]), ev("c", 3, ["Rome"]), ev("d", 4)]
    const quiet = Object.fromEntries(buildLinks(events).map((l) => [l.tag, l.quiet]))
    expect(quiet).toEqual({ Rome: true, JC: false, source: true })
  })
})

describe("source lines", () => {
  it("runs from the source to the event, and only between loaded events", () => {
    const events = [ev("birth", -100, [], { citations: [cite("macrobius"), cite("not loaded")] }), ev("macrobius", 431)]
    expect(buildLinks(events)).toMatchObject([{ kind: "support", from: "macrobius", to: "birth", quiet: false }])
  })
  it("only lets a source draw on others", () => {
    const citations = [cite("old", "DrawsOn")]
    const events = [ev("old", 431), ev("study", 2006, [], { citations, eventIsCreationOfSource: true }), ev("battle", 500, [], { citations })]
    expect(buildLinks(events).map((l) => [l.kind, l.to])).toEqual([["draws", "study"], ["support", "battle"]])
  })
})

describe("highlighting", () => {
  const source = { eventIsCreationOfSource: true }
  const events = [
    ev("birth", -100, ["JC", "only here"], { citations: [cite("macrobius")] }),
    ev("death", -44, ["JC"], { citations: [cite("dio")] }),
    ev("macrobius", 431, [], { ...source, citations: [cite("study")] }),
    ev("dio", 229, [], source),
    ev("study", 2006, [], { ...source, citations: [cite("macrobius", "DrawsOn"), cite("dio", "DrawsOn")] }),
  ]
  const links = buildLinks(events)
  const find = (kind, to) => links.find((l) => l.kind === kind && l.to === to)
  const lit = (link) => highlightedLinks(links, highlightForLink(link))

  it("lights a tag's whole line", () => {
    expect(pairs(lit(find("tag", "death")))).toEqual(["birth>death"])
  })
  it("lights everything behind a claim, also the sources' sources, but not what they draw on", () => {
    expect(pairs(lit(find("support", "birth")))).toEqual(["macrobius>birth", "study>macrobius"])
  })
  it("lights everything a work draws on", () => {
    expect(pairs(lit(find("draws", "study")))).toEqual(["macrobius>study", "dio>study"])
  })
  it("covers the events on the line, or the one event with a tag nothing else has", () => {
    const ids = (h) => highlightedEventIds(events, links, h)
    expect(ids({ kind: "support", eventId: "birth" })).toEqual(["birth", "macrobius", "study"])
    expect(ids({ kind: "tag", tag: "only here" })).toEqual(["birth"])
    expect(ids(null)).toEqual([])
  })
  it("doesn't loop forever on sources that support each other", () => {
    const circle = buildLinks([ev("a", 1, [], { citations: [cite("b")] }), ev("b", 1, [], { citations: [cite("a")] })])
    expect(highlightedLinks(circle, { kind: "support", eventId: "a" })).toHaveLength(2)
  })
})
