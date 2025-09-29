import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/useColorScheme';
// --- 1. Import the AuthProvider ---
import { AuthProvider } from '../context/Authcontext';


export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [loaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  if (!loaded) {
    return null;
  }

  return (
    // --- 2. Wrap the app with the AuthProvider ---
    <AuthProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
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
    headerTintColor: '#5a33a3',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
    // statusBarColor: '#000',
    // statusBarStyle: 'light', 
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
    headerTintColor: '#5a33a3',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
    statusBarColor: '#000',
    // statusBarStyle: 'light', 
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
    headerTintColor: '#5a33a3',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
    statusBarColor: '#000',
    // statusBarStyle: 'light', 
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
    headerTintColor: '#5a33a3',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
    statusBarColor: '#000',
    // statusBarStyle: 'light', 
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
    headerTintColor: '#5a33a3',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
    statusBarColor: '#000',
    // statusBarStyle: 'light', 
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
    headerTintColor: '#5a33a3',
    headerTitleStyle: {
      fontWeight: 'bold',
    },
    statusBarColor: '#000',
    // statusBarStyle: 'light', 
  }} 
/>

{/* admin panel */}
<Stack.Screen 
        name="admin"
        options={{ 
            presentation: 'modal',
            title: 'Admin Approval Panel',
            headerStyle: { backgroundColor: '#5a33a3' },
            headerTintColor: '#fff',
            headerTitleStyle: {
                fontWeight: 'bold',
            },
        }} 
    />
     <Stack.Screen 
        name="organizeEvent"
        options={{ 
            presentation: 'modal',
            title: '',
            headerStyle: { backgroundColor: '#fff' },
            headerTintColor: '#5a33a3',
            statusBarStyle: 'dark',
        }} 
    />
<Stack.Screen name="+not-found" />
</Stack>
<StatusBar style="dark" />
  </ThemeProvider>
</AuthProvider>
  );
}
