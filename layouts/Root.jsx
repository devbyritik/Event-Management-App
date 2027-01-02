import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';

import AnimatedSplash from '../components/AnimatedSplash';
import DialogHost from '../components/DialogHost';
import ImageCropHost from '../components/ImageCropper';
import NotificationsManager from '../components/NotificationsManager';
import RealtimeConnection from '../components/RealtimeConnection';
import { Brand, HeaderOptions } from '../constants/brand';
import { AuthProvider, useAuth } from '../context/Authcontext';
import { auth } from '../firebaseConfig';

// Keep the native splash up until our animated splash has rendered its first frame.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 300, fade: true });

// Status bar icon color per route: "light" (white icons) on dark/purple tops,
// "dark" (black icons) on white tops. One status bar for the whole app avoids
// screens fighting over it.
// Status bar is "light" (white icons) only on screens with a dark top:
// the auth hero and the splash. Everything else uses a light top → dark icons.
const LIGHT_STATUS_ROUTES = new Set(['(auth)', '(tabs)/events', 'leaderboard']);
const statusBarStyleFor = (segments) => {
  const [first, second] = segments;
  if (LIGHT_STATUS_ROUTES.has(first) || LIGHT_STATUS_ROUTES.has(`${first}/${second}`)) return 'light';
  return 'dark';
};

// The app is designed for light mode; keep navigation colors consistent.
const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Brand.primary,
    background: Brand.background,
    card: Brand.surface,
    text: Brand.text,
    border: Brand.border,
  },
};

// Shared look for every modal stack screen: white header, centered bold title.
const modalScreen = {
  ...HeaderOptions,
  presentation: 'modal',
  headerTitleAlign: 'center',
};

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}

function RootNavigator() {
  const { user, loading, needsEmailVerification } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const [splashDone, setSplashDone] = useState(false);
  const [fontsLoaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });
  const ready = fontsLoaded && !loading;

  // Auth gate: logged-out users always land on the login screen.
  // (Login / sign-up navigate into the app themselves after success.)
  useEffect(() => {
    if (!ready) return;
    const inAuthGroup = segments[0] === '(auth)';
    // auth.currentUser is set as soon as sign-in succeeds, even before the
    // profile listener has delivered `user` — checking both avoids a false redirect.
    if (!user && !auth.currentUser && !inAuthGroup) router.replace('/login');
    // Signed in but the email isn't verified yet → the verification screen only.
    else if (user && needsEmailVerification && segments[0] !== 'verifyEmail') router.replace('/verifyEmail');
  }, [ready, user, segments, router, needsEmailVerification]);

  const finishSplash = useCallback(() => setSplashDone(true), []);

  return (
    <View style={{ flex: 1, backgroundColor: Brand.deep }}>
      {ready && (
      <ThemeProvider value={AppTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="verifyEmail" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="chat/[id]" options={{ headerShown: false }} />
          <Stack.Screen
            name="newMessage"
            options={{
              ...modalScreen,
              title: 'New Message',
              headerStyle: { backgroundColor: '#EEE8FF' },
              headerTintColor: '#1F1A3D',
              headerTitleStyle: { ...modalScreen.headerTitleStyle, color: '#1F1A3D' },
            }}
          />
          <Stack.Screen name="createTeam" options={{ ...modalScreen, title: 'Create a New Team' }} />
          <Stack.Screen name="myTeams" options={{ ...modalScreen, title: 'My Teams' }} />
          <Stack.Screen name="myCertificates" options={{ ...modalScreen, title: 'My Certificates' }} />
          <Stack.Screen name="accountSettings" options={{ ...modalScreen, title: 'Personal Information' }} />
          <Stack.Screen name="updatePhoneNumber" options={{ ...modalScreen, title: 'Update Phone Number' }} />
          <Stack.Screen name="registeredEvents" options={{ ...modalScreen, title: 'Registered Events' }} />
          <Stack.Screen name="admin" options={{ ...modalScreen, title: 'Admin Panel' }} />
          <Stack.Screen name="organizeEvent" options={{ ...modalScreen, title: '', headerStyle: { backgroundColor: '#ECE6FF' } }} />
          <Stack.Screen name="changePassword" options={{ ...modalScreen, title: 'Change Password' }} />
          <Stack.Screen name="createAccount" options={{ ...modalScreen, title: 'Create Account' }} />
          <Stack.Screen name="leaderboard" options={{ ...modalScreen, title: 'Leaderboard' }} />
          <Stack.Screen name="eventRequests" options={{ ...modalScreen, title: 'Event Requests' }} />
          <Stack.Screen name="manageEvents" options={{ ...modalScreen, title: 'Manage Events' }} />
          <Stack.Screen name="joinOrganization" options={{ ...modalScreen, title: 'Join Organisation' }} />
          <Stack.Screen name="organizations" options={{ ...modalScreen, title: 'Organisations' }} />
          <Stack.Screen name="help" options={{ ...HeaderOptions, title: 'Report a Problem', headerTitleAlign: 'center' }} />
          <Stack.Screen name="userQueries" options={{ ...HeaderOptions, title: 'User Queries', headerTitleAlign: 'center' }} />
          <Stack.Screen name="query/[id]" options={{ ...HeaderOptions, title: 'Query', headerTitleAlign: 'center' }} />
          <Stack.Screen name="announcements" options={{ ...modalScreen, title: 'Announcements' }} />
          <Stack.Screen name="certificateDesigns" options={{ ...modalScreen, title: 'Certificate Designs' }} />
          <Stack.Screen name="certificateDesigner" options={{ ...HeaderOptions, title: 'Certificate Design', headerTitleAlign: 'center' }} />
          <Stack.Screen name="organization/[id]" options={{ ...HeaderOptions, title: 'Organisation' }} />
          <Stack.Screen name="results/[id]" options={{ ...HeaderOptions, title: 'Publish Results' }} />
          <Stack.Screen name="tickets/[id]" options={{ ...HeaderOptions, title: 'Entry Tickets' }} />
          <Stack.Screen name="participants/[id]" options={{ ...HeaderOptions, title: 'Participants' }} />
          <Stack.Screen name="anchor/[id]" options={{ ...HeaderOptions, title: 'Anchor list' }} />
          <Stack.Screen name="scanTickets/[id]" options={{ ...HeaderOptions, title: 'Scan Tickets' }} />
          <Stack.Screen name="idCards/[id]" options={{ ...HeaderOptions, title: 'ID Cards' }} />
          <Stack.Screen name="+not-found" />
        </Stack>
        <NotificationsManager uid={user?.uid || null} />
      </ThemeProvider>
      )}
      {!splashDone && <AnimatedSplash ready={ready} onFinish={finishSplash} />}
      <ImageCropHost />
      <DialogHost />
      <RealtimeConnection />
      <StatusBar style={splashDone ? statusBarStyleFor(segments) : 'light'} animated />
    </View>
  );
}
