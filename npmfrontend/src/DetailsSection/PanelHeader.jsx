// Fixed top bar of the details panel: what is shown, and an X to leave it.
export function PanelHeader({ label, closeLabel, onClose, disabled }) {
  return (
    <div className="flex items-center justify-between border-b border-white/[0.08] py-2.5 pl-[18px] pr-3">
      <span className="section-label">{label}</span>
      <button type="button" data-testid="close-details-button" className="btn-icon disabled:opacity-50"
        aria-label={closeLabel} title={closeLabel} onClick={onClose} disabled={disabled}>
        ✕
      </button>
    </div>
  )
}
