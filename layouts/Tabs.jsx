import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { isConversationUnread, useChatState, useConversations, visibleConversations } from '../lib/chat';
import { useQueryCount } from '../lib/queries';

// Tab bar: white floating-style bar, indigo active state with a soft pill
// behind the active icon, muted slate for inactive tabs.
export default function TabLayout() {
  // Unread conversations → badge on the Messages tab (live).
  const { user } = useAuth();
  const { items } = useConversations(user?.uid);
  const chatState = useChatState(user?.uid);
  const queryCount = useQueryCount(user); // new user queries (System Admin) / answers to mine
  // Muted and deleted chats are not counted.
  const unreadChats = visibleConversations(items, chatState)
    .filter((c) => !chatState.muted[c.id] && isConversationUnread(c, user?.uid, chatState.reads)).length;

  // Space taken by the phone's own navigation at the bottom: the 3-button bar (back / home /
  // recents) or the gesture handle. The tab bar sits ABOVE it on every phone instead of under it.
  const insets = useSafeAreaInsets();
  const bottomGap = Math.max(insets.bottom, 10);

  return (
    <Tabs
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName;
          if (route.name === 'index') iconName = focused ? 'home' : 'home-outline';
          else if (route.name === 'events') iconName = focused ? 'compass' : 'compass-outline';
          else if (route.name === 'messages') iconName = focused ? 'chatbubbles' : 'chatbubbles-outline';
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
          height: 56 + bottomGap,
          paddingTop: 8,
          paddingBottom: bottomGap,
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
      <Tabs.Screen name="events" options={{ title: 'Discover', headerShown: false }} />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          headerShown: false,
          tabBarBadge: unreadChats ? (unreadChats > 99 ? '99+' : unreadChats) : undefined,
          tabBarBadgeStyle: { backgroundColor: Brand.error, color: '#fff', fontSize: 10, fontWeight: '800' },
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          headerShown: false,
          tabBarBadge: queryCount ? (queryCount > 99 ? '99+' : queryCount) : undefined,
          tabBarBadgeStyle: { backgroundColor: Brand.error, color: '#fff', fontSize: 10, fontWeight: '800' },
        }}
      />
    </Tabs>
  );
}
