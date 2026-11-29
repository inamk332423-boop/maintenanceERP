import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../api';
import { useApp } from '../../app-context';
import { MenuButton } from '../../components/Drawer';
import { Btn, Card, Empty, Hero, Icon, Muted, Pill, Row, Screen, Section } from '../../components/ui';
import { ago, notify } from '../../util';
import { C } from '../../theme';

export default function Parts() {
  const { van, requests, refresh, t } = useApp();
  const [busy, setBusy] = useState('');
  const receive = async (id: string) => {
    setBusy(id);
    try { await api.receiveStock(id); await refresh(); } catch (e) { notify((e as Error).message); } finally { setBusy(''); }
  };
  const tone = { requested: 'warn', ready: 'info', issued: 'info', received: 'ok' } as const;
  const label = { requested: 'Waiting for the office', ready: 'Ready', issued: 'Collect and receive', received: 'Received' } as const;
  const hero = (
    <Hero compact>
      <Row between><Row gap={12}><MenuButton /><Text style={{ color: '#fff', fontSize: 31, fontWeight: '900' }}>{t('Parts')}</Text></Row><Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '700' }}>{van.reduce((n, v) => n + v.qty, 0)} {t('in my van')}</Text></Row>
      <Btn kind="light" icon="add-circle" title={t('Request from warehouse')} onPress={() => router.push('/request-stock')} />
    </Hero>
  );
  return (
    <Screen hero={hero}>
      <Section title={t('My van')} />
      <Card style={{ gap: 0, paddingVertical: 6 }}>
        {van.map((v, i) => (
          <Row key={v.sku} between style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
            <Row gap={10} style={{ flex: 1 }}>
              <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: v.qty === 0 ? C.critBg : C.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name="cube-outline" size={19} color={v.qty === 0 ? C.crit : C.brand} /></View>
              <Text style={{ flex: 1, fontSize: 18, color: C.ink, fontWeight: '600' }}>{v.name}</Text>
            </Row>
            <Text style={{ fontSize: 21, fontWeight: '900', color: v.qty === 0 ? C.crit : C.ink }}>{v.qty}</Text>
          </Row>
        ))}
      </Card>
      <Section title={t('Requests')} />
      {requests.length === 0 ? <Empty icon="file-tray" title={t('No requests yet')} text={t('Ask the warehouse for parts and track them here.')} /> : null}
      {requests.map((r) => (
        <Card key={r.id}>
          <Row between><Text style={{ fontWeight: '900', color: C.ink, fontSize: 18 }}>{r.id}</Text><Pill text={t(label[r.status])} tone={tone[r.status]} /></Row>
          <Text style={{ color: C.ink }}>{r.lines.map((l) => `${l.name} × ${r.status === 'issued' || r.status === 'received' ? l.issued ?? l.qty : l.qty}`).join(', ')}</Text>
          <Muted>{ago(r.at)}</Muted>
          {r.status === 'issued' ? <Btn kind="primary" icon="download" title={t('Receive into my van')} onPress={() => receive(r.id)} busy={busy === r.id} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
