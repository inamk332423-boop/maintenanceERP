import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, I18nManager, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../app-context';
import { LANGS } from '../i18n';
import { Icon, IconName } from './ui';
import { initials } from '../util';
import { C, PRI } from '../theme';

const DrawerCtx = createContext<{ open: () => void; close: () => void }>({ open: () => {}, close: () => {} });
export const useDrawer = () => useContext(DrawerCtx);

/** The round menu button shown at the start of each tab's header. */
export function MenuButton() {
  const { open } = useDrawer();
  const { t } = useApp();
  return (
    <Pressable onPress={open} hitSlop={10} accessibilityLabel={t('Menu')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="menu" size={24} color="#fff" />
    </Pressable>
  );
}

type Item = { icon: IconName; label: string; to: string; badge?: number; tone?: string };

/** A left (start-side) drawer with the full list of places in the app. Wrap the tabs with it. */
export function DrawerProvider({ children }: { children: React.ReactNode }) {
  const { session, lang, setLang, logout, unread, onDuty, t } = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const w = Math.min(320, width * 0.82);
  const dir = I18nManager.isRTL ? 1 : -1;
  const x = useRef(new Animated.Value(0)).current; // 0 closed, 1 open
  const [shown, setShown] = useState(false);

  const open = useCallback(() => { setShown(true); Animated.timing(x, { toValue: 1, duration: 220, useNativeDriver: true }).start(); }, [x]);
  const close = useCallback(() => { Animated.timing(x, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => setShown(false)); }, [x]);
  useEffect(() => { if (!session) setShown(false); }, [session]);

  const go = (to: string) => { close(); setTimeout(() => router.push(to as never), 200); };
  const items: Item[] = [
    { icon: 'home', label: t('Home'), to: '/' },
    { icon: 'construct', label: t('Jobs'), to: '/jobs' },
    { icon: 'cube', label: t('Parts'), to: '/parts' },
    { icon: 'notifications', label: t('Alerts'), to: '/alerts', badge: unread },
    { icon: 'time', label: t('Attendance'), to: '/attendance' },
    { icon: 'construct', label: t('My tools and uniform'), to: '/tools', tone: '#245BC4' },
    { icon: 'alert-circle', label: t('Violations and fines'), to: '/violations', tone: '#B42318' },
    { icon: 'help-buoy', label: t('Help and experts'), to: '/help', tone: '#B42318' },
    { icon: 'car', label: t('Switch driver'), to: '/drive', tone: '#B54708' },
    { icon: 'id-card', label: t('My documents'), to: '/documents', tone: '#245BC4' },
    { icon: 'wallet', label: t('Petty cash'), to: '/petty', tone: '#17704A' },
    { icon: 'list', label: t('Spare part list'), to: '/spare-parts' },
    { icon: 'document-text', label: t('Reports'), to: '/reports', tone: '#245BC4' },
    { icon: 'cube', label: t('Parts I replaced'), to: '/parts-used', tone: '#B54708' },
    { icon: 'swap-vertical', label: t('Request from warehouse'), to: '/request-stock' },
    { icon: 'receipt', label: t('Expense claim'), to: '/expense', tone: '#B45309' },
    { icon: 'business', label: t('New supplier'), to: '/supplier', tone: '#6B4FBB' },
    { icon: 'person-circle', label: t('Profile'), to: '/more' },
  ];

  return (
    <DrawerCtx.Provider value={{ open, close }}>
      {children}
      {shown ? (
        <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, zIndex: 50 }} pointerEvents="box-none">
          <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(8,20,28,0.5)', opacity: x }}>
            <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel={t('Close')} />
          </Animated.View>
          <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, width: w, backgroundColor: '#fff', transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [dir * w, 0] }) }], shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, elevation: 16 }}>
            <LinearGradient colors={[C.brand, '#0A4A4F']} style={{ paddingTop: insets.top + 24, paddingBottom: 20, paddingHorizontal: 20, gap: 10 }}>
              <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 25 }}>{initials(session?.name ?? '')}</Text>
              </View>
              <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900' }}>{lang === 'en' ? session?.name : session?.nameAr}</Text>
              <Text style={{ color: 'rgba(255,255,255,0.85)' }}>{session?.vehicle.plate} {'·'} {session?.vehicle.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: onDuty ? '#4ADE80' : '#FCA5A5' }} />
                <Text style={{ color: '#fff', fontWeight: '700' }}>{onDuty ? t('On duty') : t('Off duty')}</Text>
              </View>
            </LinearGradient>
            <ScrollView contentContainerStyle={{ padding: 10 }}>
              {items.map((it) => (
                <Pressable key={it.to} onPress={() => go(it.to)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, backgroundColor: pressed ? '#EEF3F6' : 'transparent' })}>
                  <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: (it.tone ?? C.brand) + '1A', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={it.icon} size={20} color={it.tone ?? C.brand} />
                  </View>
                  <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: C.ink }}>{it.label}</Text>
                  {it.badge ? <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: PRI.urgent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{it.badge}</Text></View> : null}
                </Pressable>
              ))}
              <View style={{ height: 1, backgroundColor: C.line, marginVertical: 8 }} />
              <Pressable onPress={() => { void setLang(LANGS[(LANGS.findIndex((x) => x.value === lang) + 1) % LANGS.length].value); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.brand + '1A', alignItems: 'center', justifyContent: 'center' }}><Icon name="language" size={20} color={C.brand} /></View>
                <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: C.ink }}>{t('Language')}</Text>
                <Text style={{ color: C.brand, fontWeight: '800' }}>{LANGS[(LANGS.findIndex((x) => x.value === lang) + 1) % LANGS.length].label}</Text>
              </Pressable>
              <Pressable onPress={async () => { close(); await logout(); router.replace('/login'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: '#FEE2E2', alignItems: 'center', justifyContent: 'center' }}><Icon name="log-out" size={20} color="#B91C1C" /></View>
                <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: '#B91C1C' }}>{t('Sign out')}</Text>
              </Pressable>
            </ScrollView>
          </Animated.View>
        </View>
      ) : null}
    </DrawerCtx.Provider>
  );
}
