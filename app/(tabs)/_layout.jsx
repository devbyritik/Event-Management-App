import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Brand } from '../../constants/brand';

// Modern minimal tab bar:
// - White header & bar, no colored banner
// - Active tab in near-black (the brand "action" color), inactive in muted stone
// - Header titles sit left-aligned with a tight weight (Notion / Linear style)
export default function TabLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName;
          if (route.name === 'index') iconName = focused ? 'home' : 'home-outline';
          else if (route.name === 'events') iconName = focused ? 'compass' : 'compass-outline';
          else if (route.name === 'profile') iconName = focused ? 'person' : 'person-outline';
          return <Ionicons name={iconName} size={size - 1} color={color} />;
        },
        tabBarActiveTintColor: Brand.text,
        tabBarInactiveTintColor: Brand.textSubtle,
        tabBarStyle: {
          backgroundColor: Brand.surface,
          borderTopColor: Brand.border,
          borderTopWidth: 0.5,
          height: 62,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.3,
          marginTop: 2,
        },
        headerStyle: {
          backgroundColor: Brand.surface,
          borderBottomColor: Brand.border,
          borderBottomWidth: 0.5,
          shadowColor: 'transparent',
          elevation: 0,
        },
        headerTitleStyle: {
          fontWeight: '800',
          fontSize: 17,
          color: Brand.text,
          letterSpacing: -0.2,
        },
        headerTintColor: Brand.text,
        headerShadowVisible: false,
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false }} />
      <Tabs.Screen name="events" options={{ title: 'Discover', headerTitleAlign: 'left' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', headerTitleAlign: 'left' }} />
    </Tabs>
  );
}
