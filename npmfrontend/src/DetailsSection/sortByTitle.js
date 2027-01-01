// Sources in the order they are shown: by title. One whose source is gone goes last.
export const sortByTitle = (items, sourceOf = (item) => item.source) =>
  [...items].sort((a, b) => {
    const [x, y] = [sourceOf(a)?.title, sourceOf(b)?.title]
    return !x - !y || (x ?? "").localeCompare(y ?? "", undefined, { sensitivity: "base", numeric: true })
  })
