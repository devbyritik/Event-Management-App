// Root of the WEBSITE. Phones use _layout.jsx; the routes and their logic are shared.
//   signed out at "/"      → the landing page
//   signed out elsewhere   → login, then back to the page that was opened
//   signed in              → every page inside the sidebar frame (web/Shell.jsx)
import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, router, usePathname, useRouter, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';

import DialogHost from '../components/DialogHost';
import ImageCropHost from '../components/ImageCropper';
import RealtimeConnection from '../components/RealtimeConnection';
import { Brand } from '../constants/brand';
import { AuthProvider, useAuth } from '../context/Authcontext';
import { auth } from '../firebaseConfig';
import Landing from '../web/Landing';
import Shell from '../web/Shell';
import { Icon, Loading, SITE, go } from '../web/kit';
import '../web/site.css';

const AppTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: Brand.primary, background: Brand.canvas, card: Brand.surface, text: Brand.text, border: Brand.border },
};

// A page opened from a link has nothing behind it: "back" then goes to the page's parent.
const PARENT = [
  [/^\/(tickets)\//, '/registeredEvents'], [/^\/(participants|anchor|scanTickets|idCards|results)\//, '/manageEvents'],
  [/^\/event\//, '/events'], [/^\/chat\//, '/messages'], [/^\/newMessage/, '/messages'], [/^\/createTeam/, '/myTeams'],
  [/^\/createAccount/, '/admin'], [/^\/certificateDesigner/, '/certificateDesigns'],
  [/^\/(accountSettings|changePassword|updatePhoneNumber|joinOrganization)/, '/profile'],
];
const parentOf = (path) => PARENT.find(([re]) => re.test(path))?.[1] || '/';
// Pages opened directly (a shared link) sit on top of Home, so every "back" in the app works.
export const unstable_settings = { initialRouteName: '(tabs)' };
let pagesOpened = 0;

// Heading of the pages that don't draw their own (the forms).
function FormHeader({ options, route }) {
  // This page starts with its own large title.
  const title = route.name === 'joinOrganization' ? '' : options.title ?? route.name;
  const parent = parentOf(`/${route.name.replace('/[id]', '/')}`);
  return (
    <div className="w-formtop"><div className="w-formhead w-app" style={{ display: 'block', height: 'auto' }}>
      <a href={parent} className="w-back" onClick={(e) => { if (pagesOpened > 1 && router.canGoBack()) { e.preventDefault(); router.back(); } else go(e, parent); }}><Icon n="back" s={16} />Back</a>
      {title ? <h1>{title}</h1> : null}
    </div></div>
  );
}

// These pages are the app's own forms, kept in a column so they stay readable on wide screens.
const FORMS = new Set(['createTeam', 'accountSettings', 'updatePhoneNumber', 'changePassword', 'createAccount', 'joinOrganization',
  'organizeEvent', 'newMessage', 'certificateDesigner', 'results/[id]']);
const pageLayout = ({ children, route }) => (FORMS.has(route.name) ? <div className="w-formcol">{children}</div> : children);

const TITLES = {
  createTeam: 'Create a team', accountSettings: 'Personal information', updatePhoneNumber: 'Update phone number',
  changePassword: 'Change password', createAccount: 'Create an account', joinOrganization: 'Join your organisation',
  organizeEvent: 'Create event', newMessage: 'New message', certificateDesigner: 'Certificate design', 'results/[id]': 'Publish results',
  'idCards/[id]': 'ID cards', 'scanTickets/[id]': 'Scan tickets',
};

export default function RootLayout() {
  return <AuthProvider><Root /></AuthProvider>;
}

function Root() {
  const { user, loading, needsEmailVerification } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const nav = useRouter();
  const wasIn = useRef(false);
  const inAuth = segments[0] === '(auth)';
  const signedIn = !!user;
  const landing = !signedIn && pathname === '/';

  useEffect(() => { pagesOpened += 1; }, [pathname]);

  useEffect(() => {
    if (loading) return;
    if (user) {
      wasIn.current = true;
      if (needsEmailVerification) { if (segments[0] !== 'verifyEmail') nav.replace('/verifyEmail'); return; }
      // Opened a link while signed out → continue to it after login.
      const next = sessionStorage.getItem('next');
      if (inAuth || pathname === '/') {
        if (next) { sessionStorage.removeItem('next'); nav.replace(next); } else if (inAuth) nav.replace('/');
      }
      return;
    }
    if (auth.currentUser || inAuth) return;
    if (wasIn.current) { wasIn.current = false; sessionStorage.removeItem('next'); nav.replace('/login'); return; } // logged out
    if (pathname === '/') return; // landing page
    sessionStorage.setItem('next', window.location.pathname + window.location.search);
    nav.replace('/login');
  }, [loading, user, needsEmailVerification, inAuth, pathname, segments, nav]);

  const pages = (
    <Stack screenLayout={pageLayout} screenOptions={{ header: (p) => <FormHeader {...p} />, animation: 'none', contentStyle: { backgroundColor: Brand.canvas } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="verifyEmail" options={{ headerShown: false }} />
      {Object.entries(TITLES).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}
    </Stack>
  );
  const framed = signedIn && !inAuth && segments[0] !== 'verifyEmail';

  return (
    <ThemeProvider value={AppTheme}>
      <View style={{ flex: 1, backgroundColor: Brand.canvas }}>
        {loading ? <div className="w-app"><Loading text={`Opening ${SITE}…`} /></div>
          : landing ? <Landing />
            : framed ? <Shell user={user}>{pages}</Shell>
              : pages}
        <ImageCropHost />
        <DialogHost />
        <RealtimeConnection />
      </View>
    </ThemeProvider>
  );
}
