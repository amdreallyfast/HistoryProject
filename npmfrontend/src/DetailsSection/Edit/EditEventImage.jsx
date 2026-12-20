import { useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { editEventStateActions } from "../../AppState/stateSliceEditEvent";
import { dataUrlToImageBinary, validateImageBase64 } from "../../api/imageDataUrl";
import { useEventImageDataUrl } from "../../api/useEventImageDataUrl";

export function EditEventImage() {
  const editState = useSelector((state) => state.editEventReducer)
  const reduxDispatch = useDispatch()
  const [uploadError, setUploadError] = useState(null)
  const fileInputRef = useRef(null)

  const imageUpload = (e) => {
    // console.log({ "read image file": e })
    if (!e?.target?.files || e.target.files.length == 0) {
      throw Error("Function 'imageUpload' called without target files. Check that you called it _after_ the user selected a file to upload.")
    }

    let file = e.target.files[0]  // Only loading 1 file.
    const reader = new FileReader()
    reader.onload = () => {
      // Validate the actual bytes (magic-byte signature + size), not the client-side
      // "accept" filter or the file extension — both are trivially spoofable.
      const base64 = dataUrlToImageBinary(reader.result)
      const result = validateImageBase64(base64)
      if (!result.ok) {
        setUploadError(result.reason)
        return
      }

      setUploadError(null)
      let payload = {
        filename: file.name,
        dataUrl: reader.result
      }
      reduxDispatch(editEventStateActions.setImageDataUrl(payload))
    }

    reader.readAsDataURL(file)
  }

  const hasImage = !!(editState.imageDataUrl || editState.imageId)
  const onRemoveClicked = () => {
    reduxDispatch(editEventStateActions.removeImage())
    setUploadError(null)
    // Forget the chosen file, so picking the same one again counts as a new choice.
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  // Preview: a newly uploaded image (editState.imageDataUrl), else the revision's existing image,
  // fetched by Id when it wasn't loaded with the revision. The fetched image is display-only;
  // it's not written into edit state, so leaving it unchanged still submits ExistingImageId.
  const preview = useEventImageDataUrl(editState.imageId, editState.imageDataUrl)

  return (
    <div className="edit-section">
      <h3 className="section-heading">Image</h3>
      {preview.dataUrl ?
        <img data-testid="edit-image-preview" className="mx-auto block max-h-[200px] max-w-full rounded-lg" src={preview.dataUrl} alt="ERROR: Bad dataUrl." />
        : preview.loading ?
          <span className="field-hint">Loading image…</span>
          :
          <span className="field-hint">No image</span>
      }
      <div className="flex items-center justify-between gap-2">
        {/* To load multiple, add the "multiple" field. */}
        <input ref={fileInputRef} data-testid="image-upload-input" className="min-w-0 text-xs text-ink-muted file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-ink hover:file:bg-white/15" type="file" onInput={(e) => imageUpload(e)} accept="image/png, image/jpeg" />
        {hasImage && (
          <button type="button" data-testid="remove-image-button" className="btn-danger min-h-8 shrink-0 px-2.5 text-xs" onClick={onRemoveClicked}>
            Remove image
          </button>
        )}
      </div>
      {uploadError &&
        <div data-testid="image-upload-error" className="field-error">{uploadError}</div>
      }
    </div>
  )
}
