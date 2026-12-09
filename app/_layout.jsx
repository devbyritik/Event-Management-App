import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';

import AnimatedSplash from '../components/AnimatedSplash';
import { Brand } from '../constants/brand';
import { AuthProvider, useAuth } from '../context/Authcontext';

// Keep the native splash up until our animated splash has rendered its first frame.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 300, fade: true });

// Status bar icon color per route: "light" (white icons) on dark/purple tops,
// "dark" (black icons) on white tops. One status bar for the whole app avoids
// screens fighting over it.
// Status bar is "light" (white icons) only on screens with a dark top:
// the auth hero and the splash. Everything else uses a light top → dark icons.
const LIGHT_STATUS_ROUTES = new Set(['(auth)']);
const statusBarStyleFor = (segments) => {
  const [first, second] = segments;
  if (LIGHT_STATUS_ROUTES.has(first) || LIGHT_STATUS_ROUTES.has(`${first}/${second}`)) return 'light';
  return 'dark';
};

// The app is designed for light mode; keep navigation colors consistent.
const AppTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: Brand.primary, background: Brand.background },
};

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}

function RootNavigator() {
  const { user, loading } = useAuth();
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
    if (!user && !inAuthGroup) router.replace('/login');
  }, [ready, user, segments, router]);

  const finishSplash = useCallback(() => setSplashDone(true), []);

  return (
    <View style={{ flex: 1, backgroundColor: Brand.deep }}>
      {ready && (
      <ThemeProvider value={AppTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen 
  name="createTeam"
  options={{ 
    presentation: 'modal',
    title: 'Create a New Team',
    
    // 1. Makes the header background white
    headerStyle: { backgroundColor: '#fff' },

    // 2. Makes the header title text purple
    headerTintColor: '#18181B',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
  }} 
/>

{/* my team */}
<Stack.Screen 
  name="myTeams"
  options={{ 
    presentation: 'modal',
    title: 'My Teams',
    headerTitleAlign: 'center',
    headerStyle: { backgroundColor: '#fff' },
    headerTintColor: '#18181B',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
  }} 
/>
{/* my certificates */}
<Stack.Screen 
  name="myCertificates"
  options={{ 
    presentation: 'modal',
    title: 'My Certificates',
    headerTitleAlign: 'center',
    headerStyle: { backgroundColor: '#fff' },
    headerTintColor: '#18181B',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
  }} 
/>
{/* acount settings */}
<Stack.Screen 
  name="accountSettings"
  options={{ 
    presentation: 'modal',
    title: 'Personal Details',
    headerTitleAlign: 'center',
    headerStyle: { backgroundColor: '#fff' },
    headerTintColor: '#18181B',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
  }} 
/>
{/* update Phone no. */}
<Stack.Screen 
  name="updatePhoneNumber"
  options={{ 
    presentation: 'modal',
    title: 'Update Phone Number',
    headerTitleAlign: 'center',
    headerStyle: { backgroundColor: '#fff' },
    headerTintColor: '#18181B',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
  }} 
/>
{/* registered screen */}
<Stack.Screen 
  name="registeredEvents"
  options={{ 
    presentation: 'modal',
    title: 'Registered Events',
    headerTitleAlign: 'center',
    headerStyle: { backgroundColor: '#fff' },
    headerTintColor: '#18181B',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
  }} 
/>

{/* admin panel */}
<Stack.Screen 
        name="admin"
        options={{ 
            presentation: 'modal',
            title: 'Admin Panel',
            headerStyle: { backgroundColor: '#fff' },
            headerTintColor: '#18181B',
            headerTitleStyle: {
                fontWeight: 'bold',
            },
            headerShadowVisible: false,
        }} 
    />
     <Stack.Screen 
        name="organizeEvent"
        options={{ 
            presentation: 'modal',
            title: '',
            headerStyle: { backgroundColor: '#fff' },
            headerTintColor: '#18181B',
        }} 
    />
<Stack.Screen name="+not-found" />
</Stack>
      </ThemeProvider>
      )}
      {!splashDone && <AnimatedSplash ready={ready} onFinish={finishSplash} />}
      <StatusBar style={splashDone ? statusBarStyleFor(segments) : 'light'} animated />
    </View>
  );
}
