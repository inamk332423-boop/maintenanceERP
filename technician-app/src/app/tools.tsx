import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import type { ToolItem, ToolRequest } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H2, Muted, Pill, Row, Screen, Section, TopBar } from '../components/ui';
import { TranslateBox } from '../components/TranslateBox';
import { ago, notify } from '../util';
import { C } from '../theme';

const ST: Record<ToolRequest['status'], { label: string; tone: 'ok' | 'warn' | 'crit' | 'info' | 'mute' }> = {
  requested: { label: 'Waiting for the office', tone: 'warn' }, ordering: { label: 'Being bought', tone: 'info' }, issued: { label: 'Issued, please confirm', tone: 'info' },
  received: { label: 'Received', tone: 'ok' }, rejected: { label: 'Rejected', tone: 'crit' }, cancelled: { label: 'Cancelled', tone: 'mute' },
};

/** My tools and uniform, and the request workflow: request, the office approves and issues, the technician confirms. */
export default function Tools() {
  const { t } = useApp();
  const [items, setItems] = useState<ToolItem[]>([]);
  const [reqs, setReqs] = useState<ToolRequest[]>([]);
  const [form, setForm] = useState(false);
  const [kind, setKind] = useState<'tool' | 'uniform'>('tool');
  const [item, setItem] = useState('');
  const [qty, setQty] = useState('1');
  const [size, setSize] = useState('');
  const [reason, setReason] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState(false);
  const load = useCallback(async () => { const [a, r] = await Promise.all([api.myTools(), api.toolRequests()]); setItems(a); setReqs(r); }, []);
  useEffect(() => { void load().catch(() => {}); }, [load]);

  const send = async () => {
    if (!item.trim()) { notify(t('Write what you need.')); return; }
    setBusy(true);
    try {
      await api.requestTool({ kind, item: item.trim(), qty: Math.max(1, parseInt(qty, 10) || 1), size: kind === 'uniform' ? size.trim() : undefined, reason: reason.trim() || undefined, urgent });
      setForm(false); setItem(''); setQty('1'); setSize(''); setReason(''); setUrgent(false); await load(); notify(t('Request sent to the office'));
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const act = async (fn: () => Promise<void>) => { try { await fn(); await load(); } catch (e) { notify((e as Error).message); } };
  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: on ? C.brand : '#ECEFF1' });
  const card = (a: ToolItem) => (
    <Card key={a.id} stripe={a.ack ? undefined : C.warn}>
      <Row between><Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: C.ink }}>{a.item}{a.qty > 1 ? ` × ${a.qty}` : ''}{a.size ? ` · ${t('Size')} ${a.size}` : ''}</Text><Pill text={t(a.cond === 'new' ? 'New' : a.cond === 'good' ? 'Good' : a.cond === 'worn' ? 'Worn' : 'Damaged')} tone={a.cond === 'damaged' ? 'crit' : a.cond === 'worn' ? 'warn' : 'ok'} /></Row>
      <Muted>{a.id} {'·'} {t('Issued')} {a.issued}</Muted>
      {a.ack ? null : <Btn kind="primary" icon="checkmark" title={t('I received it')} onPress={() => act(() => api.confirmTool(a.id))} />}
      {a.cond !== 'damaged' ? <Btn title={t('Report damaged')} onPress={() => act(() => api.reportToolDamaged(a.id))} /> : null}
    </Card>
  );

  return (
    <Screen hero={<TopBar title={t('My tools and uniform')} onBack={() => router.back()} />} refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await load().catch(() => {}); setPull(false); }} tintColor={C.brand} />}>
      {form ? (
        <Card>
          <H2>{t('Request a tool or uniform')}</H2>
          <Row wrap>{(['tool', 'uniform'] as const).map((k) => <Pressable key={k} onPress={() => setKind(k)} style={chip(kind === k)}><Text style={{ color: kind === k ? '#fff' : C.ink, fontWeight: '700' }}>{t(k === 'tool' ? 'Tool' : 'Uniform')}</Text></Pressable>)}</Row>
          <Field label={t('What do you need?')} value={item} onChangeText={setItem} placeholder={t('For example: vacuum pump')} />
          <Row gap={10}>
            <View style={{ flex: 1 }}><Field label={t('Quantity')} value={qty} onChangeText={setQty} keyboardType="number-pad" /></View>
            {kind === 'uniform' ? <View style={{ flex: 1 }}><Field label={t('Size')} value={size} onChangeText={setSize} /></View> : null}
          </Row>
          <TranslateBox label={t('Why do you need it?')} value={reason} onChange={setReason} minHeight={64} />
          <Row between><Text style={{ flex: 1, color: urgent ? C.crit : C.ink, fontSize: 17, fontWeight: '700' }}>{t('Urgent: I cannot do my job without it')}</Text><Switch value={urgent} onValueChange={setUrgent} trackColor={{ true: C.crit }} /></Row>
          <Btn big kind="primary" icon="send" title={t('Send request')} onPress={send} busy={busy} />
          <Btn title={t('Cancel')} onPress={() => setForm(false)} />
        </Card>
      ) : <Btn big kind="primary" icon="add-circle" title={t('Request a tool or uniform')} onPress={() => setForm(true)} />}

      <Section title={`${t('My requests')} (${reqs.length})`} />
      {reqs.length === 0 ? <Muted>{t('No requests yet.')}</Muted> : reqs.map((r) => (
        <Card key={r.id} stripe={r.status === 'rejected' ? C.crit : r.status === 'received' ? C.ok : C.warn}>
          <Row between><Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: C.ink }}>{r.item}{r.qty > 1 ? ` × ${r.qty}` : ''}{r.size ? ` · ${r.size}` : ''}</Text><Pill text={t(ST[r.status].label)} tone={ST[r.status].tone} /></Row>
          <Muted>{r.id} {'·'} {t(r.kind === 'tool' ? 'Tool' : 'Uniform')}{r.urgent ? ` · ${t('Urgent')}` : ''} {'·'} {ago(r.at)}</Muted>
          {r.why ? <Text style={{ color: C.crit }}>{t('Reason')}: {r.why}</Text> : null}
          {r.log.map((l, i) => <Muted key={i}>{new Date(l.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} {'·'} {l.by} {'·'} {t(l.what)}</Muted>)}
          {r.status === 'requested' ? <Btn title={t('Cancel request')} onPress={() => act(() => api.cancelToolRequest(r.id))} /> : null}
          {r.status === 'issued' && r.assetId ? <Btn kind="primary" icon="checkmark" title={t('I received it')} onPress={() => act(() => api.confirmTool(r.assetId as string))} /> : null}
        </Card>
      ))}

      <Section title={`${t('Tools')} (${items.filter((a) => a.kind === 'tool').length})`} />
      {items.filter((a) => a.kind === 'tool').map(card)}
      <Section title={`${t('Uniform')} (${items.filter((a) => a.kind === 'uniform').length})`} />
      {items.filter((a) => a.kind === 'uniform').map(card)}
    </Screen>
  );
}
