// Website: ID cards of an event. The card itself is the same HTML as in the app.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ID_ROLES } from '../lib/idCards';
import { Avatar, Btn, Card, Empty, Icon, Loading, Note, Page, Search, Seg, Split, plural } from './kit';

const MM = 96 / 25.4;

function Preview({ make, orientation }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const [cw, ch] = orientation === 'horizontal' ? [85.6 * MM, 54 * MM] : [54 * MM, 85.6 * MM];
  const zoom = size.w ? Math.max(0.5, Math.min((size.w - 40) / cw, (size.h - 40) / ch, 1.6)) : 0;
  return (
    <div ref={box} className="w-idpreview" style={{ height: orientation === 'horizontal' ? Math.min(380, size.w ? size.w * 0.75 : 380) : 560 }}>
      {zoom ? <iframe title="ID card preview" srcDoc={make(zoom)} /> : null}
    </div>
  );
}

export default function IdCards(p) {
  const { event, org, people, shown, counts, selected, busy, saving } = p;
  const tabs = useMemo(() => p.filters.map((f) => ({ value: f.value, label: `${f.label} ${counts[f.value]}` })), [p.filters, counts]);
  return (
    <Page
      title="ID cards" sub={event.title} back={{ href: '/manageEvents', label: 'Manage events' }}
      actions={<Btn icon="download" busy={busy === 'all'} disabled={!shown.length || !!busy} onClick={() => p.onShare(shown, 'all', true)}>{`Download ${plural(shown.length, 'card')} (A4)`}</Btn>}
    >
      <Split
        main={(
          <>
            <Card title={selected ? selected.name : 'Sample card'} action={selected ? <Btn kind="s" small icon="download" busy={busy === selected.key} disabled={!!busy} onClick={() => p.onShare([selected], selected.key, false)}>Download this card</Btn> : null}>
              <Preview make={p.previewFor} orientation={p.orientation} />
            </Card>
            <Card title="People">
              <div className="w-stack">
                <Seg value={p.filter} onChange={p.setFilter} options={tabs} />
                <Search value={p.term} onChange={p.setTerm} placeholder="Search name, department or team" />
                {p.missingPhotos ? <Note tone="warn">{`${plural(p.missingPhotos, 'person', 'people')} without a profile picture. Their card shows initials.`}</Note> : null}
                {p.loading ? <Loading /> : !shown.length ? <Empty icon="card" title={people.length ? 'Nobody matches this filter' : 'No participants, co-ordinators or teachers yet'} /> : (
                  <ul className="w-idlist">
                    {shown.map((x) => {
                      const role = ID_ROLES[x.role];
                      return (
                        <li key={x.key} className={selected?.key === x.key ? 'on' : ''}>
                          <button type="button" onClick={() => p.onSelect(x.key)} aria-pressed={selected?.key === x.key}>
                            <Avatar name={x.name} photo={x.photoURL} size={38} />
                            <span><strong>{x.name}</strong><small>{[x.department, x.team ? `Team ${x.team}` : ''].filter(Boolean).join(', ') || (x.photoURL ? '' : 'No profile picture yet')}</small></span>
                            <em style={{ color: role.color, background: role.soft }}>{role.label}</em>
                          </button>
                          <Btn kind="g" small icon="download" label={`Download ID card of ${x.name}`} busy={busy === x.key} disabled={!!busy} onClick={() => p.onShare([x], x.key, false)} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          </>
        )}
        side={!p.canChooseDesign ? (
          <Card title="Card design"><p className="w-muted">The Organisation Admin chooses the design. You can view and download the cards.</p></Card>
        ) : (
          <>
            <Card title="Card design">
              <div className="w-stack">
                <Seg value={p.orientation} onChange={p.chooseOrientation} options={p.orientations.map(({ value, label }) => ({ value, label }))} />
                <div className="w-iddesigns">
                  {p.designs.map((d) => (
                    <button key={d.key} type="button" className={d.key === p.template ? 'on' : ''} disabled={!!saving} aria-pressed={d.key === p.template} onClick={() => p.chooseTemplate(d.key)}>
                      {p.thumb(d)}<span>{saving === `design:${d.key}` ? 'Saving…' : d.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </Card>
            <Card title={`Colour: ${p.colorName}`}>
              <div className="w-idcolors">
                {p.colors.map((c) => (
                  <button key={c.key} type="button" disabled={!!saving} aria-label={`${c.name} colour`} aria-pressed={c.key === p.colorKey} className={c.key === p.colorKey ? 'on' : ''}
                    style={{ '--c': c.a, background: `linear-gradient(135deg, ${c.a}, ${c.b}, ${c.c})` }} onClick={() => p.chooseColor(c.key)}>
                    {c.key === p.colorKey ? <Icon n="check" s={16} /> : null}
                  </button>
                ))}
              </div>
            </Card>
            {!org.logoURL ? <Note>{org.name ? `${org.name} has no logo yet, so cards show its initials.` : 'This event has no organisation, so cards show initials instead of a logo.'}</Note> : null}
            {p.canChooseEditors ? (
              <Card title="Teachers who can customise">
                {p.teachers.length ? (
                  <div className="w-stack">
                    {p.teachers.map((t) => {
                      const on = (event.idCardEditors || []).includes(t.uid);
                      return (
                        <label key={t.uid} className="w-check">
                          <input type="checkbox" checked={on} disabled={!!saving} onChange={() => p.toggleEditor(t.uid)} /> {t.name || 'Teacher'}
                        </label>
                      );
                    })}
                    <p className="w-muted">Everyone else can only download the cards.</p>
                  </div>
                ) : <p className="w-muted">No teachers on this event yet. Add them in Manage events, event team.</p>}
              </Card>
            ) : null}
          </>
        )}
      />
    </Page>
  );
}
