import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Brand } from '../../constants/brand';

// Tab bar: white floating-style bar, indigo active state with a soft pill
// behind the active icon, muted slate for inactive tabs.
export default function TabLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName;
          if (route.name === 'index') iconName = focused ? 'home' : 'home-outline';
          else if (route.name === 'events') iconName = focused ? 'compass' : 'compass-outline';
          else if (route.name === 'profile') iconName = focused ? 'person' : 'person-outline';
          return (
            <View
              style={{
                width: 48,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: focused ? Brand.primarySoft : 'transparent',
              }}
            >
              <Ionicons name={iconName} size={size - 3} color={color} />
            </View>
          );
        },
        tabBarActiveTintColor: Brand.primary,
        tabBarInactiveTintColor: Brand.textSubtle,
        tabBarStyle: {
          backgroundColor: Brand.surface,
          borderTopColor: Brand.border,
          borderTopWidth: 1,
          height: 66,
          paddingTop: 8,
          paddingBottom: 10,
          shadowColor: Brand.hero,
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.05,
          shadowRadius: 12,
          elevation: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.2,
          marginTop: 2,
        },
        headerStyle: {
          backgroundColor: Brand.canvas,
          shadowColor: 'transparent',
          elevation: 0,
        },
        headerTitleStyle: {
          fontWeight: '800',
          fontSize: 22,
          color: Brand.text,
          letterSpacing: -0.4,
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
