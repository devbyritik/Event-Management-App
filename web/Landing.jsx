// The page visitors see before they sign in (website only).
import { Stack } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { Art, Btn, Grid, Icon, Logo, SITE } from './kit';

const FEATURES = [
  ['compass', 'Discover events', 'See events from your own college and public events from others. Filter by date, fee and category.'],
  ['users', 'Register as a team', 'Invite members by name. Each person accepts, then the leader registers everyone together.'],
  ['qr', 'QR entry tickets', 'One ticket for each registration. Organisers scan it at the gate, and it works only once.'],
  ['award', 'Certificates', 'Winners, participants and co-ordinators get certificates on the design your college uploads.'],
  ['trophy', 'Leaderboard', 'Earn points for taking part and for winning, and see your rank.'],
  ['chat', 'Messages and news', 'Message other members and get announcements from your organisers.'],
];
const PEOPLE = [
  ['Students', 1, ['Register alone or in a team', 'Keep tickets and certificates in one place', 'Request an event for your department']],
  ['Organisers', 0, ['See and export the participants list', 'Print ID cards for the whole event', 'Scan tickets and publish results']],
  ['Colleges', 2, ['Approve events before they go live', 'Manage departments and staff roles', 'Use your own certificate designs']],
];
// Link to the Android app file. The button is shown only when this is set at build time.
const APP_URL = process.env.EXPO_PUBLIC_ANDROID_APP_URL || '';

export default function Landing() {
  return (
    <div className="w-site">
      <Stack.Screen options={{ headerShown: false, title: `${SITE} · College events, tickets and certificates` }} />
      <header className="w-wrap w-land-top">
        <span className="w-brand"><Logo s={36} />{SITE}</span>
        <nav><a href="#features">Features</a><a href="#who">Who it is for</a></nav>
        <div className="w-row" style={{ gap: 12 }}><Btn kind="g" href="/login">Log in</Btn><Btn kind="c" href="/signup">Sign up</Btn></div>
      </header>
      <section className="w-land-hero">
        <div className="w-land-art"><Art seed="festangan-hero" pal={0} cols={9} rows={9} /></div>
        <div className="w-wrap">
          <div style={{ flex: '1 1 480px', minWidth: 0 }}>
            <h1>Every college event, from poster to certificate</h1>
            <p>Find events, register alone or with a team, enter with a QR ticket, and get your certificate when the results are out.</p>
            <div className="w-row" style={{ gap: 12 }}>
              <Btn kind="g" big icon="compass" href="/signup">Get started</Btn>
              {APP_URL ? <a className="w-btn w-big" style={{ background: '#7A2114', color: '#fff' }} href={APP_URL}><Icon n="download" s={18} />Download the app</a> : null}
            </div>
          </div>
          <div style={{ flex: '1 1 300px', display: 'flex', justifyContent: 'center' }}>
            <div className="w-pass" aria-hidden="true">
              <div className="w-poster" style={{ height: 110 }}><Art seed="ticket" pal={1} cols={7} rows={3} /></div>
              <div style={{ padding: 20 }}>
                <h3 style={{ fontSize: 22 }}>Robo Rumble</h3>
                <div className="w-mut" style={{ fontSize: 14, margin: '4px 0 16px' }}>Sat 23 Jan, 10:00 am, Robotics Lab</div>
                <div style={{ display: 'flex', justifyContent: 'center', borderTop: '2px dashed #D3CCE8', paddingTop: 18 }}><QRCode value="Festangan sample ticket" size={160} color="#1F1A3D" /></div>
                <div style={{ textAlign: 'center', fontSize: 14, fontWeight: 600, marginTop: 10 }}>Sample team ticket, 4 people</div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="features" className="w-wrap w-land-sec">
        <h2>One place for the whole event</h2>
        <Grid min={320} gap={32}>{FEATURES.map(([i, t, d]) => <div key={t} className="w-feat"><Icon n={i} s={28} /><h3>{t}</h3><p>{d}</p></div>)}</Grid>
      </section>
      <section id="who" style={{ background: '#FFE9DE' }}>
        <div className="w-wrap w-land-sec">
          <h2>Made for everyone on campus</h2>
          <Grid min={300} gap={24}>
            {PEOPLE.map(([t, pal, list]) => (
              <div key={t} className="w-card" style={{ padding: 0, overflow: 'hidden', borderColor: '#F0DDD0' }}>
                <div className="w-poster" style={{ height: 96 }}><Art seed={t} pal={pal} cols={9} rows={3} /></div>
                <div style={{ padding: 24 }}><h3 style={{ fontSize: 23 }}>{t}</h3>{list.map((l) => <div key={l} className="w-tick"><Icon n="check" w={2.2} /><span>{l}</span></div>)}</div>
              </div>
            ))}
          </Grid>
        </div>
      </section>
      <footer style={{ background: '#1F1A3D', color: '#fff' }}>
        <div className="w-wrap w-between" style={{ paddingTop: 50, paddingBottom: 50 }}>
          <div><h2 style={{ fontSize: 30 }}>Ready for your next event?</h2><p style={{ marginTop: 8, color: '#D9D4F0' }}>{SITE} works on computers, tablets and phones.</p></div>
          <Btn kind="c" big href="/signup">Create an account</Btn>
        </div>
      </footer>
    </div>
  );
}
