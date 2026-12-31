// Activities of an event with an activity plan, on the website: the card on the event page and the
// pop-up where activities (and teams) are chosen. State and rules: hooks/useActivityPicker.js.
import { POSITION_META, winnersAt } from '../constants/rewards';
import { MAX_DETAIL, detailFields, detailsOf } from '../lib/activityDetails';
import { modeLabel, timeLabel } from '../lib/activityPlan';
import { Btn, Card, Chip, Field, Popup, TextLink, plural } from './kit';

const dayName = (d) => d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const facts = ({ a, left }) => [modeLabel(a), a.venue, left === null ? '' : left ? `${plural(left, 'spot')} left` : 'Full'].filter(Boolean).join(', ');
const Day = ({ date }) => (date ? <h3 className="w-actday">{dayName(date)}</h3> : null);

// What a participant will perform (song, dance type…). Which activity asks what: lib/activityDetails.js.
export function DetailInputs({ activity, values, missing, onChange, team, disabled }) {
  const fields = detailFields(activity);
  if (!fields.length) return null;
  return (
    <div className="w-actask">
      {fields.map((f) => (
        <Field key={f.label} label={`${f.label}${f.optional ? ' (optional)' : ''}`} value={values?.[f.label] || ''} onChange={(e) => onChange(activity, f.label, e.target.value)}
          placeholder={f.placeholder} maxLength={MAX_DETAIL} disabled={disabled} error={missing?.[f.label] ? 'Please fill this in' : ''} />
      ))}
      <p className="w-sub">{team ? 'Fill this once for the whole team. ' : ''}You can’t change it after you register.</p>
    </div>
  );
}
export const DetailLines = ({ items }) => items.map((d) => <div key={d.key} className="w-mut" style={{ overflowWrap: 'anywhere' }}>{d.label}: <strong>{d.value}</strong></div>);

export function ActivitiesCard({ event, rows, uid, hasCertificate }) {
  return (
    <Card title="Activities" action={hasCertificate ? <TextLink href="/myCertificates">View my certificates</TextLink> : null}>
      {rows.map((row) => {
        const { a, join } = row;
        const done = event.activityResults?.[a.id];
        const places = [1, 2, 3].filter((p) => winnersAt(done?.results, p).length);
        return (
          <div key={a.id}>
            <Day date={row.day} />
            <div className="w-act">
              <div className="w-grow">
                <div className="w-strong">{a.name}</div>
                <div className="w-mut">{timeLabel(a)}</div>
                <div className="w-sub">{facts(row)}</div>
                {join ? <DetailLines items={detailsOf(join, a.name)} /> : null}
                {done ? (
                  <div className="w-actwin">
                    {places.length ? places.map((p) => (
                      <div key={p}><span aria-hidden="true">{POSITION_META[p].medal}</span><span className="w-hidden">{POSITION_META[p].label}: </span> {winnersAt(done.results, p).map((w) => `${w.teamName ? `Team ${w.teamName}` : w.name}${(w.memberIds || []).includes(uid) ? ' (you)' : ''}`).join(', ')}</div>
                    )) : <span className="w-sub">Results are out. Everyone got a participation certificate.</span>}
                  </div>
                ) : null}
              </div>
              {join ? <Chip tone="ok" icon="check">{join.teamName ? `Team ${join.teamName}` : 'Joined'}</Chip> : null}
            </div>
          </div>
        );
      })}
    </Card>
  );
}

export function ActivityPopup({ picker }) {
  const { rows, picked, several } = picker;
  if (!picker.open) return null;
  return (
    <Popup title={several ? 'Choose activities' : 'Choose an activity'} sub={several ? 'Pick as many as you like. Two at the same time can’t be picked together.' : 'You can take part in one activity of this event.'} onClose={picker.close}
      actions={<>{picker.problem ? <span className="w-err w-grow" role="alert">{picker.problem}</span> : null}<Btn kind="g" onClick={picker.close} disabled={picker.busy}>Cancel</Btn><Btn onClick={picker.confirm} busy={picker.busy} disabled={!picked.length}>{picked.length > 1 ? `Join ${picked.length} activities` : 'Join activity'}</Btn></>}>
      {rows.map((row) => {
        const { a, join, on, reason } = row;
        const off = !!join || !!reason;
        return (
          <div key={a.id}>
            <Day date={row.day} />
            <div className={`w-actpick${on ? ' w-on' : ''}${off ? ' w-off' : ''}`}>
              <label>
                <input type={several ? 'checkbox' : 'radio'} name="activity" checked={on || !!join} disabled={off || picker.busy} onChange={() => picker.toggle(a)} />
                <span className="w-grow">
                  <span className="w-strong">{a.name}</span>
                  <span className="w-mut">{timeLabel(a)}</span>
                  <span className="w-sub">{facts(row)}</span>
                </span>
                {join ? <Chip tone="ok" icon="check">{join.teamName ? `Team ${join.teamName}` : 'Joined'}</Chip> : reason && reason !== 'Full' ? <Chip tone="warn">{reason}</Chip> : null}
              </label>
              {on && a.mode !== 'solo' ? (
                <div className="w-actteam">
                  <div className="w-grow">
                    <Field as="select" label={`Take part in ${a.name}`} value={row.choice} onChange={(e) => picker.choose(a, e.target.value)}
                      options={[
                        ...(a.mode === 'both' ? [{ value: 'alone', label: 'Alone' }] : [{ value: '', label: 'Choose a team' }]),
                        ...row.teams.filter((t) => !t.problem).map((t) => ({ value: t.id, label: `Team ${t.name} (${plural(t.size, 'member')})` })),
                      ]} />
                  </div>
                  <Btn kind="g" icon="plus" onClick={() => picker.createTeam(a)}>New team</Btn>
                  {row.teams.filter((t) => t.problem).map((t) => <p key={t.id} className="w-sub">Team {t.name} can’t join: {t.problem}</p>)}
                  {row.teams.filter((t) => t.id === row.choice && t.waiting).map((t) => <p key={t.id} className="w-sub">{plural(t.waiting, 'invited person has', 'invited people have')} not accepted yet and won’t be included.</p>)}
                </div>
              ) : null}
              {on ? <DetailInputs activity={a.name} values={row.answers} missing={row.missing} onChange={picker.answer} team={!!row.choice && row.choice !== 'alone'} disabled={picker.busy} /> : null}
              {row.error ? <div className="w-err" role="alert">{row.error}</div> : null}
            </div>
          </div>
        );
      })}
    </Popup>
  );
}
