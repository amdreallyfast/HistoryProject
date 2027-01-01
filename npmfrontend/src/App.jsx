import { useRef } from 'react'
import { useSelector } from 'react-redux'
import { SearchSectionMain } from './SearchSection/SearchSectionMain'
import { GlobeSectionMain } from "./GlobeSection/GlobeSectionMain"
import { DetailsMain } from './DetailsSection/DetailsMain'
import { Timeline } from './Timeline/Timeline'
import { AccountToolbar } from './Account/AccountToolbar'
import { AccountDialog } from './Account/AccountDialog'
import './App.css'

// Layout (claudePlans/13): the globe canvas fills the window and the panels float over it as
// glass cards. The overlay grid ignores the mouse (pointer-events-none) so the empty middle
// cell passes input through to the globe; each panel takes the mouse back.
function App() {
  const editing = useSelector((state) => state.editEventReducer.editModeOn)
  // The empty middle cell: the globe is centered on it (see GlobeSection/ViewOffset).
  const freeAreaRef = useRef(null)

  return (
    <div className='relative w-screen h-screen overflow-hidden text-ink'>
      <div className='absolute inset-0'>
        <GlobeSectionMain freeAreaRef={freeAreaRef} />
      </div>

      <div className='pointer-events-none absolute inset-0 grid grid-cols-[300px_minmax(0,1fr)_380px] grid-rows-[minmax(0,1fr)_auto] gap-4 p-4'>
        <section aria-label='Search' className='glass pointer-events-auto min-h-0 overflow-hidden rounded-2xl'>
          <SearchSectionMain />
        </section>

        <div ref={freeAreaRef} data-testid='globe-free-area' aria-hidden='true' />

        <div className='flex min-h-0 flex-col gap-2'>
          <AccountToolbar />
          <section aria-label='Event details' data-editing={editing} className='glass pointer-events-auto min-h-0 flex-1 overflow-hidden rounded-2xl'>
            <DetailsMain />
          </section>
        </div>

        {/* Grows with its rows, up to a quarter of the screen; then its rows scroll. */}
        <section aria-label='Timeline' className='glass pointer-events-auto col-span-3 flex max-h-[25vh] min-h-0 flex-col rounded-2xl px-[18px] pb-2 pt-2.5'>
          <Timeline />
        </section>
      </div>
      <AccountDialog />
    </div>
  )
}

export default App
