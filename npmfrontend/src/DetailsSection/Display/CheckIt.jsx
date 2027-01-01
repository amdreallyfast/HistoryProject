// Where anyone can check that a source is real, or nothing if that wasn't entered.
export function CheckIt({ isbn, checkAt }) {
  if (!isbn && !checkAt) return null
  return (
    <div data-testid="check-it" className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-2.5 py-2 text-emerald-200 [overflow-wrap:anywhere]">
      Check it yourself:{" "}
      <span className="text-ink">
        {isbn && `ISBN ${isbn}`}
        {isbn && checkAt && " · "}
        {/^https?:\/\/\S+$/i.test(checkAt)
          ? <a href={checkAt} target="_blank" rel="noopener noreferrer" className="text-accent underline">{checkAt}</a>
          : checkAt}
      </span>
    </div>
  )
}
