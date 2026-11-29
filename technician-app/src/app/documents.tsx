import React from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../app-context';
import { Card, H2, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { C } from '../theme';

/** The technician's own documents: iqama (residence ID) and driving licence, with a warning before they expire. */
export default function Documents() {
  const { session, t } = useApp();
  const status = (exp?: string) => {
    if (!exp) return <Pill text="-" tone="mute" />;
    const d = Math.ceil((Date.parse(exp) - Date.now()) / 864e5);
    return d < 0 ? <Pill text={`${t('Expired')} · ${-d}`} tone="crit" icon="alert-circle" /> : d < 60 ? <Pill text={`${t('Expires soon')} · ${d} ${t('days left')}`} tone="warn" icon="time" /> : <Pill text={`${t('Valid')} · ${d} ${t('days left')}`} tone="ok" icon="checkmark-circle" />;
  };
  const doc = (title: string, no?: string, exp?: string, stripe?: string) => (
    <Card stripe={stripe}>
      <H2>{t(title)}</H2>
      <Muted>{t('Number')}</Muted>
      <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{no ?? '-'}</Text>
      <Row between><Muted>{t('Expiry date')}: {exp ?? '-'}</Muted>{status(exp)}</Row>
    </Card>
  );
  return (
    <Screen hero={<TopBar title={t('My documents')} onBack={() => router.back()} />}>
      {doc('Iqama (residence ID)', session?.iqamaNo, session?.iqamaExp, C.info)}
      {doc('Driving licence', session?.licNo, session?.licExp, C.ok)}
      <Muted>{t('The office is told before a document expires. Renew it early so you can keep driving the company vehicle.')}</Muted>
    </Screen>
  );
}
