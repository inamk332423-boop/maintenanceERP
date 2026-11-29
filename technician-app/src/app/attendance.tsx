import React from 'react';
import { Image, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../app-context';
import { Btn, Card, Hero, Icon, Muted, Pill, Row, Screen, Section } from '../components/ui';
import { clock, elapsed, km } from '../util';
import { C } from '../theme';

export default function Attendance() {
  const { attendance: a, session, onDuty, t } = useApp();
  const last = a?.sessions[a.sessions.length - 1];
  const hero = (
    <Hero compact>
      <Row between>
        <Row gap={10}>
          <Icon name="chevron-back" size={28} color="#fff" />
          <Text onPress={() => router.back()} style={{ color: '#fff', fontSize: 29, fontWeight: '900' }}>{t('Attendance')}</Text>
        </Row>
        <Pill text={onDuty ? t('On duty') : t('Off duty')} tone="onDark" icon={onDuty ? 'radio-button-on' : 'radio-button-off'} />
      </Row>
      <Text style={{ color: 'rgba(255,255,255,0.85)' }}>{session?.vehicle.plate} {'·'} {session?.vehicle.name}{a ? ` · ${t('Last reading')} ${km(a.lastKm)} km` : ''}</Text>
    </Hero>
  );
  return (
    <Screen hero={hero}>
      <Card style={{ gap: 12 }}>
        <Text style={{ fontSize: 20, fontWeight: '800', color: C.ink }}>{onDuty && last ? `${t('On duty')} · ${elapsed(last.in.at)}` : t('You are off duty')}</Text>
        <Btn big kind="primary" icon={onDuty ? 'log-out-outline' : 'log-in-outline'} title={onDuty ? t('Punch out') : t('Punch in')} onPress={() => router.push({ pathname: '/odometer', params: { kind: onDuty ? 'out' : 'in' } })} />
      </Card>
      {a?.sessions.length ? <Section title={t('Today')} /> : null}
      {a?.sessions.map((s, i) => (
        <Card key={i}>
          <Row between>
            <View style={{ gap: 4, flex: 1 }}>
              <Row gap={6}><Icon name="log-in-outline" size={18} color={C.ok} /><Text style={{ color: C.ink, fontWeight: '700' }}>{clock(s.in.at)} {'·'} {km(s.in.km)} km</Text></Row>
              {s.out ? <Row gap={6}><Icon name="log-out-outline" size={18} color={C.crit} /><Text style={{ color: C.ink, fontWeight: '700' }}>{clock(s.out.at)} {'·'} {km(s.out.km)} km</Text></Row> : <Muted>{t('On duty')}</Muted>}
              {s.out ? <Muted>{km(s.out.km - s.in.km)} km</Muted> : null}
            </View>
            <Row>
              <Image source={{ uri: s.in.photo }} style={{ width: 58, height: 44, borderRadius: 8, backgroundColor: C.line }} />
              {s.out ? <Image source={{ uri: s.out.photo }} style={{ width: 58, height: 44, borderRadius: 8, backgroundColor: C.line }} /> : null}
            </Row>
          </Row>
        </Card>
      ))}
      <Section title={t('History')} />
      {a?.history.map((h) => (
        <Card key={h.date}>
          <Row between><Text style={{ fontWeight: '800', color: C.ink }}>{h.date}</Text><Muted>{h.in} - {h.out}</Muted></Row>
          {h.km ? <Muted>{h.km} km</Muted> : null}
        </Card>
      ))}
    </Screen>
  );
}
