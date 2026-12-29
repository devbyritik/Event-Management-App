import { Avatar, Btn, Card, Chip, Empty, Grid, Icon, Loading, Note, Page, Person, Row, plural } from './kit';
import { isLegacyTeam } from '../lib/teams';

export default function MyTeamsWeb({ uid, teams, invites, loading, busyId, accept, decline, remove, leave }) {
  if (loading) return <Page title="My teams"><Loading /></Page>;
  return (
    <Page title="My teams" sub="Teams you lead and teams you belong to." actions={<Btn icon="plus" href="/createTeam">Create a team</Btn>}>
      {invites.map((inv) => {
        const names = inv.members.map((m) => m.name).filter(Boolean);
        return (
          <div key={inv.teamId} className="w-row" style={{ gap: 16, background: '#FFE9DE', borderRadius: 18, padding: '18px 24px' }}>
            <Icon n="mail" s={26} c="#CF3E28" />
            <div style={{ flex: '1 1 260px' }}><strong style={{ fontSize: 17 }}>{inv.leaderName} invited you to “{inv.teamName}”</strong><div className="w-mut" style={{ fontSize: 14, marginTop: 3 }}>{names.length ? `${plural(names.length, 'member')}: ${names.join(', ')}` : 'No one has joined yet.'}</div></div>
            <Row><Btn kind="g" disabled={busyId === inv.teamId} onClick={() => decline(inv)}>Decline</Btn><Btn kind="c" icon="check" busy={busyId === inv.teamId} onClick={() => accept(inv)}>Accept</Btn></Row>
          </div>
        );
      })}
      {!teams.length ? (invites.length ? null : <Empty icon="users" title="No teams yet" text="Create a team with other Festangan members, or ask a friend to add you to theirs."><Btn icon="plus" href="/createTeam">Create a team</Btn></Empty>) : (
        <Grid min={340}>
          {teams.map((t) => {
            const leader = t.leaderId === uid;
            const legacy = isLegacyTeam(t);
            const busy = busyId === t.id;
            const other = (t.members || []).find((m) => m.uid && m.uid === t.leaderId && m.uid !== uid);
            return (
              <Card key={t.id} title={t.teamName} action={<Chip tone={leader ? '' : 'grey'}>{leader ? 'Leader' : 'Member'}</Chip>}>
                {legacy ? <div style={{ marginBottom: 14 }}><Note>Members of this older team aren’t linked to accounts. Update it before registering for events.</Note></div> : null}
                <div className="w-col" style={{ gap: 12 }}>
                  {(t.members || []).map((m, i) => <Person key={m.uid || i} size={36} name={m.name || 'Member'} sub={[m.uid === uid ? 'You' : '', m.uid && m.uid === t.leaderId ? 'Leader' : '', legacy ? m.contact : m.orgName].filter(Boolean).join(', ')} />)}
                  {(t.invites || []).map((m) => <div key={m.uid} className="w-person"><Avatar name={m.name} size={36} /><div className="w-grow"><div className="w-strong">{m.name || 'Member'}</div><div className="w-sub">Invited, waiting for reply</div></div></div>)}
                </div>
                <div style={{ marginTop: 20 }}>
                  <Row>
                    {leader ? <><Btn kind="s" icon="edit" disabled={busy} href={`/createTeam?id=${t.id}`}>{legacy ? 'Update members' : 'Edit team'}</Btn><Btn kind="d" busy={busy} onClick={() => remove(t)}>Delete</Btn></>
                      : <>{other ? <Btn kind="s" icon="chat" href={`/newMessage?q=${encodeURIComponent(other.name)}`}>Message leader</Btn> : null}<Btn kind="d" busy={busy} onClick={() => leave(t)}>Leave team</Btn></>}
                  </Row>
                </div>
              </Card>
            );
          })}
        </Grid>
      )}
    </Page>
  );
}
