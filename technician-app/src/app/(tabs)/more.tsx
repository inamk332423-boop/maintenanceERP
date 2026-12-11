import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { api, isDemo } from '../../api';
import { useApp } from '../../app-context';
import { Btn, Card, Hero, Icon, IconName, Muted, Screen, Section, Segmented } from '../../components/ui';
import { initials } from '../../util';
import { LANGS } from '../../i18n';
import { C } from '../../theme';

function Item({ icon, label, onPress, tone = C.brand }: { icon: IconName; label: string; onPress: () => void; tone?: string }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: tone + '1A', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={20} color={tone} /></View>
      <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: C.ink }}>{label}</Text>
      <Icon name="chevron-forward" size={18} color={C.muted} />
    </Pressable>
  );
}

export default function Profile() {
  const { session, lang, setLang, logout, refresh, t } = useApp();
  const demo = async (fn?: () => Promise<void>) => { if (fn) { await fn(); await refresh(); } };
  const hero = (
    <Hero>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 34 }}>{initials(session?.name ?? '')}</Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 25, fontWeight: '900' }}>{lang === 'ar' ? session?.nameAr : session?.name}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)' }}>{session?.vehicle.plate} {'·'} {session?.vehicle.name}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)' }}>{t('Badge ID')} {session?.badge} {'·'} {session?.mobile}</Text>
      </View>
    </Hero>
  );
  return (
    <Screen hero={hero}>
      <Card style={{ paddingVertical: 4 }}>
        <Item icon="time" label={t('Attendance')} onPress={() => router.push('/attendance')} />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="construct" label={t('My tools and uniform')} onPress={() => router.push('/tools')} tone="#245BC4" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="alert-circle" label={t('Violations and fines')} onPress={() => router.push('/violations')} tone="#B42318" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="help-buoy" label={t('Help and experts')} onPress={() => router.push('/help')} tone="#B42318" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="car" label={t('Switch driver')} onPress={() => router.push('/drive')} tone="#B54708" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="id-card" label={t('My documents')} onPress={() => router.push('/documents')} tone="#245BC4" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="wallet" label={t('Petty cash')} onPress={() => router.push('/petty')} tone="#17704A" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="list" label={t('Spare part list')} onPress={() => router.push('/spare-parts')} />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="document-text" label={t('Reports')} onPress={() => router.push('/reports')} tone="#245BC4" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="cube" label={t('Parts I replaced')} onPress={() => router.push('/parts-used')} tone="#B54708" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="receipt" label={t('Expense claim')} onPress={() => router.push('/expense')} tone="#B45309" />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Item icon="business" label={t('New supplier')} onPress={() => router.push('/supplier')} tone="#6B4FBB" />
      </Card>
      <Section title={t('Language')} />
      <Segmented value={lang} onChange={(l) => { void setLang(l); }} options={LANGS} />
      {isDemo ? (
        <>
          <Section title="Demo tools" />
          <Card>
            <Muted>Try what the technician sees when the office acts.</Muted>
            <Btn icon="notifications" title="Office assigns me a new job" onPress={() => demo(api.simulateAssign)} />
            <Btn icon="cube" title="Office issues my parts request" onPress={() => demo(api.simulateIssue)} />
            <Btn icon="wallet" title="Office pays my petty cash request" onPress={() => demo(api.simulatePettyPay)} />
            <Btn icon="checkmark-done" title="Office approves my weekly invoices" onPress={() => demo(api.simulatePettyApprove)} />
          </Card>
        </>
      ) : null}
      <Btn kind="danger" icon="log-out" title={t('Sign out')} onPress={async () => { await logout(); router.replace('/login'); }} />
      <Muted style={{ textAlign: 'center' }}>ServicePro Technician {Constants.expoConfig?.version} {isDemo ? '(demo data)' : ''}</Muted>
    </Screen>
  );
}
