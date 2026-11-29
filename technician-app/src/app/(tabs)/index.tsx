import React, { useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../app-context';
import { Btn, Card, Empty, Hero, Icon, Muted, Pill, ProgressBar, Row, Screen, Section, Tile } from '../../components/ui';
import { MenuButton } from '../../components/Drawer';
import { JobCard } from '../../components/JobCard';
import { priPill, statusPill } from '../../components/pills';
import { ago, clock, elapsed, greeting, hh, initials } from '../../util';
import { C, PRI, SHADOW } from '../../theme';

export default function Home() {
  const { jobs, session, attendance, alerts, unread, onDuty, refresh, t, lang } = useApp();
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(id); }, []);
  const pull = async () => { setBusy(true); try { await refresh(); } finally { setBusy(false); } };

  const open = jobs.filter((j) => j.status !== 'done');
  const done = jobs.length - open.length;
  const rank = { urgent: 0, high: 1, normal: 2 };
  const featured = open.find((j) => j.status === 'enroute' || j.status === 'onsite') ?? [...open].sort((a, b) => rank[a.pri] - rank[b.pri] || a.start - b.start)[0];
  const newForFeatured = featured ? alerts.some((a) => a.jobId === featured.id && a.kind === 'assigned' && !a.read) : false;
  const rest = open.filter((j) => j !== featured).slice(0, 3);
  const last = attendance?.sessions[attendance.sessions.length - 1];
  const latestAlert = alerts.find((a) => !a.read);
  const name = (lang === 'ar' ? session?.nameAr : session?.name) ?? '';
  const today = new Date().toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const hero = (
    <Hero>
      <Row between>
        <Row gap={12}>
          <MenuButton />
          <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>{initials(session?.name ?? '')}</Text>
          </View>
          <View>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 16 }}>{greeting(t)}</Text>
            <Text style={{ color: '#fff', fontSize: 25, fontWeight: '900' }}>{name.split(' ')[0]}</Text>
          </View>
        </Row>
        <Pressable onPress={() => router.push('/alerts')} hitSlop={10} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={t('Alerts')}>
          <Icon name="notifications" size={22} color="#fff" />
          {unread ? <View style={{ position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 12, fontWeight: '900', color: C.ink }}>{unread}</Text></View> : null}
        </Pressable>
      </Row>
      <Row wrap gap={8}>
        <Pill text={today} tone="onDark" icon="calendar-outline" />
        <Pill text={`${session?.vehicle.plate} · ${session?.vehicle.name}`} tone="onDark" icon="car-outline" />
      </Row>
      <View style={{ backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 20, padding: 14, gap: 12 }}>
        <Row between>
          <View style={{ flex: 1 }}>
            <Row gap={8}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: onDuty ? '#4ADE80' : '#FCA5A5' }} />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>{onDuty ? t('On duty') : t('Off duty')}</Text>
            </Row>
            <Text style={{ color: 'rgba(255,255,255,0.8)', marginTop: 2 }}>{onDuty && last ? `${t('since')} ${clock(last.in.at)} · ${elapsed(last.in.at)}` : t('Punch in to start your day')}</Text>
          </View>
          <Btn kind="light" title={onDuty ? t('Punch out') : t('Punch in')} icon={onDuty ? 'log-out-outline' : 'log-in-outline'} onPress={() => router.push({ pathname: '/odometer', params: { kind: onDuty ? 'out' : 'in' } })} />
        </Row>
        <View style={{ gap: 6 }}>
          <Row between><Text style={{ color: '#fff', fontWeight: '700' }}>{t('Today')}</Text><Text style={{ color: '#fff' }}>{done} / {jobs.length} {t('jobs done')}</Text></Row>
          <ProgressBar light value={jobs.length ? done / jobs.length : 0} />
        </View>
      </View>
    </Hero>
  );

  return (
    <Screen hero={hero} refreshControl={<RefreshControl refreshing={busy} onRefresh={pull} tintColor={C.brand} />}>
      {latestAlert ? (
        <Pressable onPress={() => router.push('/alerts')}>
          <View style={{ backgroundColor: C.warnBg, borderRadius: 16, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icon name="notifications" size={22} color={C.warn} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.warn }}>{t(latestAlert.title)}</Text><Text style={{ color: C.muted }} numberOfLines={1}>{latestAlert.body.split('\n')[0]} {'·'} {ago(latestAlert.at)}</Text></View>
            <Icon name="chevron-forward" size={18} color={C.warn} />
          </View>
        </Pressable>
      ) : null}

      <Section title={featured ? (featured.status === 'enroute' || featured.status === 'onsite' ? t('Current job') : t('Next job')) : t('Jobs')} />
      {featured ? (
        <Card style={{ padding: 18, gap: 10 }} stripe={PRI[featured.pri]}>
          <Row between>
            <Row gap={8}><Text style={{ color: C.brand, fontWeight: '900', fontSize: 27 }}>{featured.id}</Text>{newForFeatured ? <Pill text={t('NEW')} tone="crit" icon="sparkles" /> : null}</Row>
            {priPill(featured.pri, t)}
          </Row>
          <Text style={{ fontSize: 21, fontWeight: '800', color: C.ink }}>{featured.title}</Text>
          <Row gap={6}><Icon name="business-outline" size={16} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{featured.cust}</Text></Row>
          <Row gap={6}><Icon name="location-outline" size={16} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{featured.site}</Text></Row>
          <Row gap={6}><Icon name="time-outline" size={16} color={C.muted} /><Text style={{ color: C.muted }}>{hh(featured.start)} - {hh(featured.start + featured.dur)}</Text>{statusPill(featured, t)}</Row>
          <Row gap={10} style={{ marginTop: 6 }}>
            <View style={{ flex: 1 }}><Btn big kind="primary" icon="arrow-forward" title={featured.status === 'assigned' ? t('Open job') : t('Continue')} onPress={() => router.push('/job/' + featured.id)} /></View>
            <Btn big icon="navigate" title="" onPress={() => { const q = featured.lat != null ? `${featured.lat},${featured.lng}` : encodeURIComponent(featured.site + ' Jeddah'); void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`); }} />
          </Row>
        </Card>
      ) : (
        <Card><Empty icon="checkmark-done-circle" title={jobs.length ? t('All jobs done') : t('No jobs yet')} text={t('Jobs the office assigns to you appear here.')} /></Card>
      )}

      <Row gap={10}>
        <Tile icon="list" label={t('Spare part list')} onPress={() => router.push('/spare-parts')} />
        <Tile icon="document-text" label={t('Reports')} onPress={() => router.push('/reports')} tone="#245BC4" />
        <Tile icon="receipt" label={t('Expense claim')} onPress={() => router.push('/expense')} tone="#B45309" />
        <Tile icon="business" label={t('New supplier')} onPress={() => router.push('/supplier')} tone="#6B4FBB" />
      </Row>

      {rest.length ? <Section title={t('Later today')} action={t('See all')} onAction={() => router.push('/jobs')} /> : null}
      {rest.map((j) => <JobCard key={j.id} job={j} />)}
      {!rest.length && featured ? <Muted style={{ textAlign: 'center' }}>{done} / {jobs.length} {t('jobs done')}</Muted> : null}
    </Screen>
  );
}
