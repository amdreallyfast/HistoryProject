import { useRef } from 'react'
import { SearchSectionMain } from './SearchSection/SearchSectionMain'
import { GlobeSectionMain } from "./GlobeSection/GlobeSectionMain"
import { DetailsMain } from './DetailsSection/DetailsMain'
import './App.css'

// Layout (claudePlans/13): the globe canvas fills the window and the panels float over it as
// glass cards. The overlay grid ignores the mouse (pointer-events-none) so the empty middle
// cell passes input through to the globe; each panel takes the mouse back.
function App() {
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

        <section aria-label='Event details' className='glass pointer-events-auto min-h-0 overflow-hidden rounded-2xl'>
          <DetailsMain />
        </section>

        <section aria-label='Timeline' className='glass pointer-events-auto col-span-3 rounded-2xl px-[18px] py-2.5'>
          <span className='section-label'>Timeline</span>
        </section>
      </div>
    </div>
  )
}

export default App
