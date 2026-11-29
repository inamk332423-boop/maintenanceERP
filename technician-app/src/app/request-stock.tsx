import React, { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H1, Muted, Row, Screen, TopBar } from '../components/ui';
import { notify } from '../util';
import { C } from '../theme';

/** Ask the warehouse for parts. The office prepares them and issues them to the van. */
export default function RequestStock() {
  const { van, refresh, t } = useApp();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([sku, n]) => ({ sku, qty: n }));
  const send = async () => {
    setBusy(true);
    try { await api.requestStock(lines, note); await refresh(); notify('Request sent to the office'); router.back(); } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Screen hero={<TopBar title={t('Request from warehouse')} onBack={() => router.back()} />}>
      <H1>{t('Request from warehouse')}</H1>
      <Muted>The office prepares your request and issues the parts to your van.</Muted>
      <Card>
        {van.map((v) => (
          <Row key={v.sku} between>
            <Text style={{ flex: 1, color: C.ink, fontSize: 18 }}>{v.name} <Text style={{ color: C.muted }}>({v.qty})</Text></Text>
            <Row>
              <Pressable onPress={() => setQty((q) => ({ ...q, [v.sku]: Math.max(0, (q[v.sku] ?? 0) - 1) }))} style={{ padding: 10 }}><Text style={{ fontSize: 25, color: C.brand }}>-</Text></Pressable>
              <Text style={{ minWidth: 20, textAlign: 'center', fontWeight: '800', fontSize: 18 }}>{qty[v.sku] ?? 0}</Text>
              <Pressable onPress={() => setQty((q) => ({ ...q, [v.sku]: (q[v.sku] ?? 0) + 1 }))} style={{ padding: 10 }}><Text style={{ fontSize: 25, color: C.brand }}>+</Text></Pressable>
            </Row>
          </Row>
        ))}
        <Field label={t('Note')} value={note} onChangeText={setNote} />
      </Card>
      <Btn big kind="primary" title={t('Send request')} onPress={send} busy={busy} disabled={!lines.length} />
      <Btn title={t('Cancel')} onPress={() => router.back()} />
    </Screen>
  );
}
