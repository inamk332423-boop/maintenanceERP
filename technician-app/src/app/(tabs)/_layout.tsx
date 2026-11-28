import React from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform } from 'react-native';
import { DrawerProvider } from '../../components/Drawer';
import { useApp } from '../../app-context';
import { C, SHADOW } from '../../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export default function TabsLayout() {
  const { session, t, unread } = useApp();
  if (!session) return <Redirect href="/login" />;
  const icon = (on: IconName, off: IconName) => ({ color, focused, size }: { color: unknown; focused: boolean; size: number }) => <Ionicons name={focused ? on : off} color={color as string} size={size + 2} />;
  return (
    <DrawerProvider>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.brand,
        tabBarInactiveTintColor: '#8A9AA3',
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', marginBottom: Platform.OS === 'ios' ? 0 : 6 },
        tabBarStyle: { height: Platform.OS === 'ios' ? 88 : 68, paddingTop: 8, backgroundColor: '#fff', borderTopWidth: 0, ...SHADOW, shadowOffset: { width: 0, height: -3 } },
        tabBarBadgeStyle: { backgroundColor: C.crit, color: '#fff', fontWeight: '800' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('Home'), tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="jobs" options={{ title: t('Jobs'), tabBarIcon: icon('construct', 'construct-outline') }} />
      <Tabs.Screen name="parts" options={{ title: t('Parts'), tabBarIcon: icon('cube', 'cube-outline') }} />
      <Tabs.Screen name="alerts" options={{ title: t('Alerts'), tabBarIcon: icon('notifications', 'notifications-outline'), tabBarBadge: unread || undefined }} />
      <Tabs.Screen name="more" options={{ title: t('Profile'), tabBarIcon: icon('person-circle', 'person-circle-outline') }} />
    </Tabs>
    </DrawerProvider>
  );
}
