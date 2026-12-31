import { useSelector } from "react-redux";
import { useEventImageDataUrl } from "../../api/useEventImageDataUrl";

export function DisplayEventImage() {
  const selectedEventState = useSelector((state) => state.selectedEventReducer)
  // Revisions from the history list carry only an image Id; fetch the image on demand.
  const image = useEventImageDataUrl(selectedEventState.imageId, selectedEventState.imageDataUrl)

  if (image.dataUrl) {
    return (
      <img data-testid="display-event-image" className="mx-auto block max-h-[200px] max-w-full rounded-lg" src={image.dataUrl} alt="ERROR: Bad dataUrl." />
    )
  }
  return (
    <span className="text-xs text-ink-faint" data-testid={image.loading ? "display-event-image-loading" : undefined}>
      {image.loading ? "Loading image…" : image.error ? "Couldn't load the image." : "No image"}
    </span>
  )
}
