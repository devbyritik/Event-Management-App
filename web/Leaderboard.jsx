// Leaderboard on the website: a lit stage with the top 3 on a gold / silver / bronze podium (the
// phone app's night stage), beside it 4th place onwards (5 per page), and how points are earned.
import { useState } from 'react';
import { POINTS } from '../constants/rewards';
import { Avatar, Btn, Card, Empty, Icon, Loading, Page, Pager, Person, Popup, Seg, plural, usePages } from './kit';

const METAL = { 1: ['#FFE48F', '#F2AE1C', '#8A5600'], 2: ['#F6F7FD', '#AEB4CF', '#474D69'], 3: ['#FFD0A8', '#D97F42', '#74340F'] };
const PER_PAGE = 5;
const ORDINAL = { 1: '1st', 2: '2nd', 3: '3rd' };
const MEDALS = [['gold', 1], ['silver', 2], ['bronze', 3]];

// Gradients shared by every medal, crown and wreath on the page.
const Metals = () => (
  <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
    <defs>{Object.entries(METAL).map(([n, [a, b]]) => <linearGradient key={n} id={`metal${n}`} x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>)}</defs>
  </svg>
);

function Medal({ place, s = 40, number = true }) {
  const dark = METAL[place][2];
  return (
    <svg aria-hidden="true" width={s} height={s} viewBox="0 0 40 40" style={{ flex: 'none' }}>
      <path d="M9 2h9l5 13h-9z" fill="#4F46E5" /><path d="M31 2h-9l-5 13h9z" fill="#7C73F2" />
      <circle cx="20" cy="25" r="13" fill={`url(#metal${place})`} stroke={dark} strokeOpacity=".35" />
      <circle cx="20" cy="25" r="9.500" fill="none" stroke={dark} strokeOpacity=".3" />
      {number ? <text x="20" y="30" textAnchor="middle" fontSize="14" fontWeight="700" fontFamily="Outfit, sans-serif" fill={dark}>{place}</text> : null}
    </svg>
  );
}

const Crown = () => (
  <svg aria-hidden="true" className="w-crown" viewBox="0 0 64 44">
    <path d="M6 38 2 12l15 10L32 3l15 19 15-10-4 26z" fill="url(#metal1)" /><path d="M6 38h52v5H6z" fill="#D98F0B" />
    <circle cx="32" cy="29" r="4" fill="#FF705A" /><circle cx="18" cy="31" r="2.500" fill="#fff" /><circle cx="46" cy="31" r="2.500" fill="#fff" />
  </svg>
);

const LEAVES = [-1, 1].flatMap((side) => [66, 46, 26, 6, -14, -34].map((a) => [side, a]));
const Wreath = () => (
  <svg aria-hidden="true" className="w-wreath" viewBox="-100 -100 200 200">
    {LEAVES.map(([side, a]) => (
      <g key={`${side}${a}`} transform={`scale(${side} 1) rotate(${a}) translate(78 0)`} fill="url(#metal1)">
        <ellipse rx="6.500" ry="15" transform="rotate(-26)" /><ellipse cx="12" cy="6" rx="5" ry="12" transform="rotate(24)" opacity=".75" />
      </g>
    ))}
  </svg>
);

// Paper confetti in the upper corners of the stage: [left %, top %, turn, colour, round]
const PAPER = ['#FF705A', '#F7C948', '#A5A0FA', '#fff', '#FFA090'];
const CONFETTI = Array.from({ length: 26 }, (_, i) => {
  const spread = (k) => (Math.abs(Math.sin((i + 1) * k)) * 9973) % 1; // same places every time
  const x = 2 + spread(12.9) * 33;
  return [i % 2 ? 99 - x : x, 3 + spread(78.2) * 27, spread(37.7) * 180, PAPER[i % 5], i % 4 === 0];
});

function Place({ place, group, name, onMore }) {
  const shown = group.slice(0, 2);
  const size = place === 1 ? 88 : 70;
  return (
    <li className={`w-place w-place${place}`} aria-label={`${ORDINAL[place]} place`}>
      <div className="w-winner">
        {shown.length ? (
          <>
            {place === 1 ? <Crown /> : null}
            <div className={`w-faces${shown.length > 1 ? ' w-two' : ''}`}>
              {place === 1 && shown.length === 1 ? <Wreath /> : null}
              {shown.map((r) => <span key={r.id} className="w-ring"><Avatar name={r.fullName} size={shown.length > 1 ? Math.round(size * 0.78) : size} /></span>)}
            </div>
            <div className="w-names">{shown.map((r) => <strong key={r.id}>{name(r)}</strong>)}</div>
            {group.length > 2 ? <button type="button" className="w-tied" onClick={() => onMore(place)}>+{group.length - 2} more tied</button> : null}
            <span className="w-score"><b>{group[0].points}</b> points{group.length > 1 ? ' each' : ''}</span>
          </>
        ) : (
          <><span className="w-vacant"><Icon n="user" s={26} /></span><div className="w-names"><strong>Still open</strong></div><span className="w-score">Who will take it?</span></>
        )}
      </div>
      <div className="w-block" aria-hidden="true"><i /><span>{place}</span></div>
    </li>
  );
}

function Standing({ mine, rows, uid }) {
  if (!mine?.rank) {
    return <div className="w-standing"><div className="w-grow"><strong>You are not ranked yet</strong><p>Your first event gives you {POINTS.participation} points.</p></div><Btn icon="compass" small href="/events">Find an event</Btn></div>;
  }
  // The next score above yours (only known when you are on the board shown here).
  const above = rows.some((r) => r.id === uid) ? rows.filter((r) => r.points > mine.points).pop() : null;
  return (
    <div className="w-standing">
      <span className="w-standrank">#{mine.rank}</span>
      <div className="w-grow">
        <strong>You have {plural(mine.points, 'point')}</strong>
        <p>{mine.rank === 1 ? 'You are at the top. Keep going to stay there.' : above ? `${plural(above.points - mine.points, 'point')} to reach #${mine.rank - 1}` : 'Join more events to climb higher.'}</p>
      </div>
    </div>
  );
}

function MedalCount({ of: person }) {
  const list = MEDALS.filter(([k]) => Number(person[k]) > 0);
  return (
    <span className="w-medals">
      {list.map(([k, n]) => <span key={k} title={`${person[k]} ${k}`}><Medal place={n} s={24} number={false} /><span aria-hidden="true">{person[k]}</span><span className="w-hidden">{`${person[k]} ${k} `}</span></span>)}
    </span>
  );
}

// 4th place onwards, 5 people at a time.
function Rankings({ people, uid, name, about }) {
  const [shown, pager] = usePages(people, PER_PAGE);
  if (!people.length) {
    return <div className="w-noranks"><span className="w-emptyicon"><Icon n="trophy" s={28} /></span><h3>4th place is open</h3><p>Join an event and take the next spot.</p></div>;
  }
  return (
    <>
      <ol className="w-board" start={pager.from + 1}>
        {shown.map((r) => (
          <li key={r.id} className={r.id === uid ? 'w-boardme' : undefined}>
            <span className="w-boardrank">{r.rank}</span>
            <div className="w-person">
              <Avatar name={r.fullName} size={42} />
              <div className="w-grow"><div className="w-strong w-cut">{name(r)}</div><div className="w-sub w-cut" title={about(r)}>{about(r)}</div></div>
            </div>
            <div className="w-boardpts"><span><b>{r.points}</b> points</span><MedalCount of={r} /></div>
          </li>
        ))}
      </ol>
      <Pager {...pager} label="Ranking pages" />
    </>
  );
}

const EARN = [[1, 'Win 1st place', POINTS[1]], [2, 'Win 2nd place', POINTS[2]], [3, 'Win 3rd place', POINTS[3]], [0, 'Take part', POINTS.participation]];

// rows: the best `topN` people, already ranked.
export default function LeaderboardWeb({ rows, mine, uid, loading, topN, tab, setTab, orgName }) {
  const [more, setMore] = useState(null); // the place whose tied names are open
  const at = (n) => rows.filter((r) => r.rank === n).sort((a, b) => Number(b.id === uid) - Number(a.id === uid));
  const name = (r) => (r.id === uid ? 'You' : r.fullName || 'Participant');
  const about = (r) => [r.department, r.orgName || 'External'].filter(Boolean).join(', ');
  return (
    <Page title="Leaderboard" sub={tab === 'org' ? `The top ${topN} people of ${orgName} by points.` : `The top ${topN} people by points.`} actions={loading || !mine ? null : <Standing mine={mine} rows={rows} uid={uid} />}>
      <Metals />
      {orgName ? <div><Seg value={tab} onChange={setTab} options={[{ value: 'org', label: 'My organisation' }, { value: 'global', label: 'Global' }]} /></div> : null}
      {loading ? <Loading /> : (
        <>
          {rows.length ? (
            <div className="w-boardsplit">
              <section className="w-stage" aria-label="Top 3">
                <svg aria-hidden="true" className="w-beams" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <defs><linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#CFC7FF" stopOpacity=".34" /><stop offset="1" stopColor="#CFC7FF" stopOpacity="0" /></linearGradient></defs>
                  <path d="M20-2h5L36 100H2zM47.500-2h5L70 100H30zM80-2h-5L64 100h34z" fill="url(#beam)" />
                </svg>
                <div className="w-confetti" aria-hidden="true">{CONFETTI.map(([x, y, turn, c, round], i) => <i key={i} style={{ left: `${x}%`, top: `${y}%`, background: c, transform: `rotate(${turn}deg)`, ...(round ? { width: 8, height: 8, borderRadius: '50%' } : null) }} />)}</div>
                <ol className="w-podium">{[2, 1, 3].map((n) => <Place key={n} place={n} group={at(n)} name={name} onMore={setMore} />)}</ol>
              </section>
              <Card title="Rankings" className="w-ranks" action={<span className="w-sub">From 4th place</span>}>
                <Rankings people={rows.filter((r) => r.rank > 3)} uid={uid} name={name} about={about} />
              </Card>
            </div>
          ) : <Empty icon="trophy" title="The leaderboard is empty" text="Points appear once event results are published." />}
          <section className="w-card w-earncard">
            <div><h2>How to earn points</h2><p className="w-sub">Added when the results of an event are published.</p></div>
            <ul className="w-earn">
              {EARN.map(([n, label, pts]) => <li key={label}>{n ? <Medal place={n} /> : <span className="w-earnicon"><Icon n="ticket" /></span>}<span><b>+{pts}</b>{label}</span></li>)}
            </ul>
          </section>
        </>
      )}
      {more ? (
        <Popup title={`Tied for ${ORDINAL[more]} place`} sub={`${plural(at(more)[0]?.points ?? 0, 'point')} each`} onClose={() => setMore(null)}>
          <div className="w-list">{at(more).map((r) => <Person key={r.id} name={r.fullName || 'Participant'} sub={r.id === uid ? 'You' : about(r)} />)}</div>
        </Popup>
      ) : null}
    </Page>
  );
}
