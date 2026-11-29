import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import type { CatalogItem } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Empty, Icon, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { notify } from '../util';
import { C } from '../theme';

/** The full spare part list: what each part costs and where it is (this van, main warehouse). Ask the warehouse for what you need. */
export default function SpareParts() {
  const { t, refresh } = useApp();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [q, setQ] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState(false);
  const load = () => api.catalog().then(setItems).catch(() => {});
  useEffect(() => { void load(); }, []);

  const list = useMemo(() => items.filter((i) => (i.name + ' ' + i.sku + ' ' + i.brand).toLowerCase().includes(q.trim().toLowerCase())), [items, q]);
  const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([sku, n]) => ({ sku, qty: n }));
  const send = async () => {
    setBusy(true);
    try { await api.requestStock(lines, ''); await refresh(); notify(t('Send request'), t('Request sent to the office')); router.back(); } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const bump = (sku: string, d: number) => setQty((m) => ({ ...m, [sku]: Math.max(0, (m[sku] ?? 0) + d) }));

  return (
    <Screen
      hero={<TopBar title={t('Spare part list')} onBack={() => router.back()} />}
      refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await load(); setPull(false); }} tintColor={C.brand} />}
      bottom={lines.length ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, backgroundColor: C.surface, borderTopWidth: 1, borderTopColor: C.line }}><Btn big kind="primary" icon="cart" title={`${t('Request from warehouse')} (${lines.reduce((n, l) => n + l.qty, 0)})`} onPress={send} busy={busy} /></View> : undefined}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12 }}>
        <Icon name="search" size={20} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={t('Search parts')} placeholderTextColor="#9AA9B1" style={{ flex: 1, fontSize: 19, paddingVertical: 12 }} />
      </View>
      {list.length === 0 ? <Empty icon="cube" title={t('No parts found')} /> : null}
      {list.map((i) => (
        <Card key={i.sku}>
          <Row between>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 19, fontWeight: '800', color: C.ink }}>{i.name}</Text>
              <Muted>{i.sku} {'·'} {i.brand} {'·'} SAR {i.price.toLocaleString('en-US')}</Muted>
            </View>
            <Row gap={6}>
              <Pressable onPress={() => bump(i.sku, -1)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#ECF0F3', alignItems: 'center', justifyContent: 'center' }}><Icon name="remove" size={22} /></Pressable>
              <Text style={{ fontWeight: '900', fontSize: 20, minWidth: 24, textAlign: 'center', color: C.ink }}>{qty[i.sku] ?? 0}</Text>
              <Pressable onPress={() => bump(i.sku, 1)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={22} color="#fff" /></Pressable>
            </Row>
          </Row>
          <Row gap={8} wrap>
            <Pill text={`${t('In my van')}: ${i.van}`} tone={i.van > 0 ? 'ok' : 'crit'} icon="car" />
            <Pill text={`${t('Main warehouse')}: ${i.main}`} tone={i.main > 0 ? 'info' : 'crit'} icon="business" />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
