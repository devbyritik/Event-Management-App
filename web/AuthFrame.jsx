// Sign-in pages on the website: arch art on the left, the form on the right.
import { Stack } from 'expo-router';
import { A, Art, Logo, SITE } from './kit';

export default function AuthFrame({ heading, sub, footer, children }) {
  return (
    <div className="w-auth">
      <Stack.Screen options={{ headerShown: false, title: `${heading} · ${SITE}` }} />
      <div className="w-authart">
        <Art seed="festangan-auth" pal={0} cols={9} rows={13} />
        <div className="w-authcard">
          <A href="/" className="w-brand"><Logo s={40} />{SITE}</A>
          <p>College events, teams, tickets and certificates in one place.</p>
        </div>
      </div>
      <main className="w-authform">
        <div>
          <A href="/" className="w-brand w-authhome"><Logo />{SITE}</A>
          <h1>{heading}</h1>
          <p className="w-authsub">{sub}</p>
          {children}
          {footer ? <div style={{ marginTop: 18 }}>{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}
