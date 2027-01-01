// One query on the website. The logic is in app/query/[id].jsx.
import { useState } from 'react';
import { LIMITS, NEXT_STATUS, statusOf, subLabel, topicLabel } from '../constants/queryTopics';
import { formatDateTime } from '../constants/rewards';
import { Btn, Card, Chip, Empty, Field, Icon, Loading, Page, Popup, Seg, Split } from './kit';

// Screenshots: a click opens the picture. onRemove: while writing the query.
export function ShotList({ images, onRemove }) {
  const [big, setBig] = useState(-1);
  return (
    <>
      {(images || []).map((src, i) => (
        <span key={i} className="w-shot">
          <button type="button" onClick={() => setBig(i)} aria-label={`Open screenshot ${i + 1}`}><img src={src} alt="" /></button>
          {onRemove ? <button type="button" className="w-shotx" onClick={() => onRemove(i)} aria-label={`Remove screenshot ${i + 1}`}><Icon n="x" s={14} /></button> : null}
        </span>
      ))}
      {images?.[big] ? <Popup wide title={`Screenshot ${big + 1}`} onClose={() => setBig(-1)}><img src={images[big]} alt={`Screenshot ${big + 1}`} style={{ display: 'block', maxWidth: '100%', maxHeight: '72vh', margin: '0 auto', borderRadius: 12 }} /></Popup> : null}
    </>
  );
}

export default function QueryWeb({ q, view, sys, shots, loading, text, setText, status, setPicked, ready, send, busy, note, savePriority, priorities, noteText, setNoteDraft, noteChanged, saveNote, remove, leave }) {
  const back = { href: sys ? '/userQueries' : '/help?tab=mine', label: sys ? 'User queries' : 'My queries', onClick: (e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); leave(); } } };
  if (loading) return <Page title="Query" back={back}><Loading /></Page>;
  if (!q) return <Page title="Query" back={back}><Empty icon="lock" title="This query is not available" text="It may have been deleted, or it belongs to someone else." /></Page>;
  const main = (
    <>
      <Card>
        <p className="w-prose">{q.text}</p>
        {q.shots ? <div className="w-shots" style={{ marginTop: 18 }}>{shots ? <ShotList images={shots} /> : <span className="w-spin" />}</div> : null}
      </Card>
      {(q.messages || []).length ? (
        <div className="w-qthread">
          {q.messages.map((m, i) => (
            <div key={i} className={(m.from === 'admin') === sys ? 'w-own' : ''}>
              <div className="w-qwho"><strong>{m.from === 'admin' ? 'Support team' : sys ? q.name || 'User' : 'You'}</strong><span>{formatDateTime(m.at)}</span></div><p>{m.text}</p>
            </div>
          ))}
        </div>
      ) : null}
      {view.mayWrite ? (
        <Card>
          <form className="w-col" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); send(); }}>
            <Field as="textarea" label={view.writeLabel} maxLength={LIMITS.message} value={text} onChange={(e) => setText(e.target.value)} />
            <div className="w-between">
              {sys ? <Seg options={NEXT_STATUS} value={status} onChange={setPicked} disabled={!!busy} /> : <span />}
              <Btn type="submit" icon="send" busy={busy === 'send'} disabled={!ready || !!busy}>{view.sendLabel}</Btn>
            </div>
          </form>
        </Card>
      ) : sys ? null : <p className="w-mut">You can write again when the support team answers.</p>}
    </>
  );
  const side = (
    <>
      <Card title="Details">
        <dl className="w-facts">{view.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{k === 'Email' ? <a className="w-link" style={{ whiteSpace: 'normal' }} href={`mailto:${v}`}>{v}</a> : v}</dd></div>)}</dl>
      </Card>
      {sys ? (
        <Card title="Private">
          <p className="w-sub" style={{ marginBottom: 16 }}>Only System Admins see this part.</p>
          <div className="w-col" style={{ gap: 18 }}>
            <div className="w-field"><span className="w-strong" style={{ fontSize: 14 }}>Priority</span><div><Seg options={priorities} value={note?.priority || 'normal'} onChange={savePriority} disabled={!!busy} /></div></div>
            <Field as="textarea" label="Note" maxLength={LIMITS.note} value={noteText} onChange={(e) => setNoteDraft(e.target.value)} />
            {noteChanged ? <div><Btn kind="s" busy={busy === 'note'} disabled={!!busy} onClick={saveNote}>Save note</Btn></div> : null}
          </div>
        </Card>
      ) : null}
      {view.mayDelete ? <div><Btn kind="d" icon="trash" disabled={!!busy} onClick={remove}>{sys ? 'Delete query' : 'Take back'}</Btn></div> : null}
    </>
  );
  return (
    <Page stickTitle title={subLabel(q)} sub={topicLabel(q)} back={back} actions={<Chip tone={statusOf(q).tone}>{sys ? statusOf(q).label : statusOf(q).mine}</Chip>}>
      <Split main={main} side={side} />
    </Page>
  );
}
