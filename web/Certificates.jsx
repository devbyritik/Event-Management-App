import { useEffect, useRef, useState } from 'react';
import { certificateMeta, formatDate } from '../constants/rewards';
import { Btn, Empty, Grid, Loading, Page, Popup, Tabs, plural } from './kit';

// Gives a certificate preview the width of its card. `shrink`: drawn at 540 px and scaled down, for
// the built-in look, whose text has a fixed size.
function Fit({ children, shrink }) {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const ob = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ob.observe(ref.current);
    return () => ob.disconnect();
  }, []);
  return <div ref={ref} style={{ borderRadius: 10, overflow: 'hidden', background: '#F3EFFC', minHeight: 180 }}>{!w ? null : shrink && w < 540 ? <div style={{ width: 540, zoom: w / 540 }}>{children(540)}</div> : children(w)}</div>;
}

export default function CertificatesWeb({ all, items, loading, filter, setFilter, wins, coordinated, points, busy, setSelected, selected, onDownload, onShare, viewer }) {
  const nameOf = (c) => { const m = certificateMeta(c); return c.position || c.type === 'coordinator' ? m.label : 'Participation'; };
  return (
    <Page title="My certificates" sub={all.length ? `${plural(all.length, 'certificate')}, ${plural(wins, 'podium finish', 'podium finishes')}, ${plural(points, 'point')}.` : 'Download or share them any time.'}
      stick={all.length ? <Tabs value={filter} onChange={setFilter} options={[
        { value: 'all', label: 'All', count: all.length }, { value: 'winner', label: 'Winner', count: wins },
        { value: 'participation', label: 'Participation', count: all.length - wins - coordinated },
        ...(coordinated ? [{ value: 'coordinator', label: 'Co-ordinator', count: coordinated }] : [])]} /> : null}>
      {loading ? <Loading /> : !items.length ? (
        <Empty icon="award" title={all.length ? 'No certificates of this kind' : 'No certificates yet'} text="When an event you joined ends and its results are published, your certificate appears here."><Btn icon="compass" href="/events">Discover events</Btn></Empty>
      ) : (
        <Grid min={280} gap={18}>
          {items.map((c) => (
            <article key={c.id} className="w-certcard">
              <button type="button" className="w-certopen" aria-label={`Open certificate for ${c.eventName}`} onClick={() => setSelected(c)}><Fit shrink={!c.templateId}>{(w) => viewer(c, w)}</Fit></button>
              <div className="w-certfoot">
                <div className="w-grow"><div className="w-strong w-cut" title={c.eventName}>{c.eventName}</div><div className="w-sub">{[nameOf(c), c.type === 'coordinator' ? '' : plural(c.points || 0, 'point')].filter(Boolean).join(', ')}</div><div className="w-sub">{formatDate(c.issuedAt || c.eventEndDate)}</div></div>
                <Btn small kind="g" icon="share" label={`Share certificate for ${c.eventName}`} title="Share" disabled={!!busy} onClick={() => onShare(c)} />
                <Btn small icon="download" label={`Download certificate for ${c.eventName} as PDF`} disabled={!!busy} onClick={() => onDownload(c)}>PDF</Btn>
              </div>
            </article>
          ))}
        </Grid>
      )}
      {selected ? (
        <Popup wide title={selected.eventName} sub={nameOf(selected)} onClose={() => setSelected(null)}
          actions={<><Btn kind="s" icon="share" busy={busy === 'share'} disabled={!!busy} onClick={() => onShare(selected)}>Share</Btn><Btn icon="download" busy={busy === 'download'} disabled={!!busy} onClick={() => onDownload(selected)}>Download PDF</Btn></>}>
          <Fit>{(w) => viewer(selected, w)}</Fit>
        </Popup>
      ) : null}
    </Page>
  );
}
