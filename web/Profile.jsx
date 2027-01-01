import { photoUriOf } from '../components/ProfilePhoto';
import { isSysAdmin, roleMeta } from '../constants/roles';
import { A, Avatar, Btn, Card, Chip, Icon, Page, Row, Split, plural } from './kit';

const Item = ({ icon, label, sub, href, onClick, count }) => {
  const inner = <><Icon n={icon} c="#4F46E5" /><span className="w-grow"><span className="w-strong" style={{ display: 'block' }}>{label}</span>{sub ? <span className="w-sub">{sub}</span> : null}</span>{count ? <span className="w-badge">{count > 99 ? '99+' : count}</span> : null}<Icon n="chev" s={16} c="#8A86A0" /></>;
  const style = { display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left', color: 'inherit', textDecoration: 'none', background: 'none', borderWidth: '1px 0 0', font: 'inherit', cursor: 'pointer' };
  return href ? <A href={href} style={style}>{inner}</A> : <button type="button" style={style} onClick={onClick}>{inner}</button>;
};

export default function ProfileWeb({ user, place, photo, stats, rank, queryCount, onLogout }) {
  const main = (
    <>
      <Card>
        <Row gap={24}>
          <button type="button" onClick={photo.openMenu} disabled={!!photo.busy} aria-label={photo.hasPhoto ? 'Change profile picture' : 'Upload profile picture'} style={{ position: 'relative', border: 0, background: 'none', padding: 0, cursor: 'pointer', borderRadius: '50%' }}>
            <Avatar name={user.fullName} photo={photoUriOf(user)} size={104} />
            <span style={{ position: 'absolute', right: 0, bottom: 2, width: 34, height: 34, borderRadius: 17, background: '#4F46E5', color: '#fff', border: '3px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{photo.busy ? <span className="w-spin" /> : <Icon n="camera" s={16} />}</span>
          </button>
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <Row gap={10}><h2 style={{ fontSize: 28, overflowWrap: 'anywhere' }}>{user.fullName || 'User'}</h2>{user.role && user.role !== 'user' ? <Chip>{roleMeta(user.role).label}</Chip> : null}</Row>
            <p className="w-mut" style={{ marginTop: 4 }}>{place}</p>
            <p className="w-sub" style={{ marginTop: 2 }}>{user.instituteId || user.email}</p>
          </div>
          <Btn kind="s" icon="edit" href="/accountSettings">Edit profile</Btn>
        </Row>
      </Card>
      <div className="w-grid" style={{ gap: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        {[...stats, [rank?.rank ? `#${rank.rank}` : '—', `Rank, ${plural(rank?.points ?? 0, 'point')}`, '/leaderboard']].map(([n, label, href]) => (
          <A key={href} href={href} className="w-card" style={{ textDecoration: 'none', color: 'inherit', padding: 20 }}><div className="w-num" style={{ fontSize: 30 }}>{n}</div><div className="w-mut">{label}</div></A>
        ))}
      </div>
    </>
  );
  const side = (
    <Card title="Account">
      <div className="w-list">
        <Item icon="user" label="Personal information" href="/accountSettings" />
        <Item icon="phone" label="Phone number" sub={user.phoneNumber || 'Not added'} href="/updatePhoneNumber" />
        <Item icon="key" label="Change password" href="/changePassword" />
        {!user.orgId && (user.role || 'user') === 'user' ? <Item icon="building" label="Join your organisation" sub="Needed to request events" href="/joinOrganization" /> : null}
        {isSysAdmin(user.role) ? null : <Item icon="help" label="Report a problem" sub={queryCount ? 'You have a new answer' : 'Get help and see my queries'} count={queryCount} href="/help" />}
      </div>
      <div style={{ marginTop: 20 }}><Btn kind="d" icon="out" full onClick={onLogout}>Log out</Btn></div>
    </Card>
  );
  return <Page title="Profile"><Split main={main} side={side} /></Page>;
}
