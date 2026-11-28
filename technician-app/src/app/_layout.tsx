import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../app-context';
import { AlertOverlay } from '../components/AlertOverlay';

function Inner() {
  const { ready, session } = useApp();
  if (!ready) return null;
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="job/[id]" options={{ presentation: 'card' }} />
        <Stack.Screen name="odometer" options={{ presentation: 'modal' }} />
        <Stack.Screen name="expense" options={{ presentation: 'modal' }} />
        <Stack.Screen name="supplier" options={{ presentation: 'modal' }} />
        <Stack.Screen name="request-stock" options={{ presentation: 'modal' }} />
      </Stack>
      {session ? <AlertOverlay /> : null}
    </>
  );
}

export default function Root() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Inner />
      </AppProvider>
    </SafeAreaProvider>
  );
}
