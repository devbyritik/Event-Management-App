// "Pick a place" on the website: a window over the page, with the search and the chosen place on the
// left and the map on the right. All the logic is in components/LocationPicker.jsx.
import { googleMapsSearch } from '../lib/places';
import { Btn, Chip, Icon, Note, Search } from './kit';

function Result({ item, onChoose, away }) {
  const tag = item.source === 'org' ? (item.mine ? 'Your organisation' : 'Registered organisation') : item.similar ? 'Similar name, check the pin' : '';
  return (
    <button type="button" className="w-mapresult" onClick={() => onChoose(item)}>
      <Icon n={item.source === 'org' ? 'building' : 'pin'} s={18} />
      <span className="w-grow">
        <span className="w-strong">{item.name}</span>
        {item.detail ? <span className="w-sub">{item.detail}</span> : null}
        {tag ? <Chip tone={item.source === 'org' ? 'ok' : 'warn'}>{tag}</Chip> : null}
      </span>
      {away ? <span className="w-sub">{away}</span> : null}
    </button>
  );
}

export default function MapPicker({
  title, onClose, map, mapStatus, retryMap, zoomBy, query, onSearch, submitSearch, results, suggestions, searching, searchedAll, searchError,
  choose, awayOf, place, detail, lookingUp, locating, locMessage, myLocation, confirm, canConfirm,
}) {
  const typed = query.trim();
  const open = typed.length >= 2 && (results.length > 0 || !!searchError || searching);
  const exact = results.some((r) => !r.similar);
  return (
    <div className="w-popwrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-pop w-mapwin">
        <div className="w-cardhead"><h2>{title}</h2><Btn kind="n" icon="x" label="Close" onClick={onClose} /></div>
        <div className="w-mapcols">
          <div className="w-mapfind">
            <Search value={query} onChange={onSearch} onSubmit={submitSearch} placeholder="Search or paste a Google Maps link" />
            {open ? (
              <div className="w-maplist" aria-live="polite">
                {results.map((r) => <Result key={r.id} item={r} onChoose={choose} away={awayOf(r)} />)}
                {searching ? <p className="w-sub">Searching…</p> : null}
                {!searching && searchError ? <p className="w-mut">{searchError}</p> : null}
                {!searching && !searchedAll && !exact ? <Btn kind="s" full icon="search" onClick={submitSearch}>Search everywhere</Btn> : null}
                {!searching && !exact ? (
                  <div className="w-mapgoogle">
                    <a className="w-btn w-btn-g w-full" href={googleMapsSearch(typed)} target="_blank" rel="noopener noreferrer"><Icon n="globe" s={18} /><span>Find it on Google Maps</span></a>
                    <p className="w-sub">Open the place there, copy the address from the browser’s address bar, and paste it in the search box above.</p>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="w-maplist">
                {suggestions.map((r) => <Result key={r.id} item={r} onChoose={choose} away={awayOf(r)} />)}
                {locMessage ? <Note icon="nav">{locMessage}</Note> : <p className="w-sub">Search, or drag the map until the pin is on the right spot.</p>}
              </div>
            )}
          </div>

          <div className="w-mapbox">
            {map}
            {mapStatus === 'loading' ? <div className="w-mapmsg" role="status"><span className="w-spin" /> Loading map…</div> : null}
            {mapStatus === 'offline' ? <div className="w-mapmsg w-mapfail" role="alert"><strong>Can’t load the map</strong><span className="w-sub">Check your internet connection. You can still search.</span><Btn small onClick={retryMap}>Try again</Btn></div> : null}
            <div className="w-mapzoom">
              <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1)}><Icon n="plus" s={18} /></button>
              <button type="button" aria-label="Zoom out" onClick={() => zoomBy(-1)}><span aria-hidden="true">−</span></button>
            </div>
          </div>

          <div className="w-mapfoot">
            <div className="w-mapplace" aria-live="polite">
              <Icon n="pin" />
              <div className="w-grow">
                {lookingUp ? <span className="w-mut">Finding the address…</span> : place ? (
                  <>
                    <div className="w-strong">{place.name}</div>
                    <div className="w-sub">{detail}</div>
                  </>
                ) : <span className="w-mut">{locating ? 'Finding your current location…' : 'No place chosen yet'}</span>}
              </div>
            </div>
            <Btn kind="g" full icon="nav" busy={locating} onClick={myLocation}>Use my current location</Btn>
            <Btn full icon="check" disabled={!canConfirm} onClick={confirm}>Use this location</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
