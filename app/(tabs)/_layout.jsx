import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';

export default function TabLayout() {
  const activeColor = '#5a33a3'; // Define the new color

  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName;

          if (route.name === 'index') {
            iconName = focused ? 'home' : 'home-outline';
          } else if (route.name === 'events') {
            iconName = focused ? 'list' : 'list-outline';
          } else if (route.name === 'profile') {
            iconName = focused ? 'person' : 'person-outline';
          }

          return <Ionicons name={iconName} size={size} color={color} />;
        },
        // Update the active tab color to match the new header
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: 'gray',
      })}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          
          // headerTintColor: activeColor,
          headerShown: false, 
          statusBarStyle: 'dark',
          
          // headerTintColor: '#fff', 
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'All Events',
          headerTitleAlign: 'center',
          headerStyle: {
            // Change the background color here
            backgroundColor: activeColor,
          },
          headerTintColor: '#fff',
          headerTitleStyle: {
            fontWeight: 'bold',
          },
          statusBarColor: activeColor,
          statusBarStyle: 'dark',
          
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          headerTitleAlign: 'center',
          headerStyle: {
            // And change it here as well
            backgroundColor: activeColor,
          },
          headerTintColor: '#fff',
          headerTitleStyle: {
            fontWeight: 'bold',
          },
          statusBarStyle: 'dark',
        }}
      />
    </Tabs>
  );
}

