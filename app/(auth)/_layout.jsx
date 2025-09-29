import React from 'react';
import { Stack } from 'expo-router';

// This layout file defines the navigation stack for the (auth) group.
export default function AuthLayout() {
  return (
    <Stack>
      {/* Each screen in this stack will not show the default header */}
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="signup" options={{ headerShown: false }} />
    </Stack>
  );
}
