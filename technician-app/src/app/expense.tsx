import React, { useState } from 'react';
import { Image, Pressable, Switch, Text } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H1, H2, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { CameraCapture } from '../components/CameraCapture';
import { ago, notify } from '../util';
import { C } from '../theme';

const CATS = ['Fuel', 'Vehicle repair', 'Tools and materials', 'Parking and tolls', 'Meals', 'Other'];

export default function Expense() {
  const { expenses, refresh, t } = useApp();
  const [cat, setCat] = useState(CATS[0]);
  const [amount, setAmount] = useState('');
  const [novat, setNovat] = useState(false);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState('');
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const a = parseFloat(amount);
    if (!(a > 0)) { setErr('Enter the amount on the receipt'); return; }
    if (!photo) { setErr('Take a photo of the receipt'); return; }
    setBusy(true);
    try { await api.submitExpense({ cat, amount: a, novat, note, photo }); await refresh(); notify('Claim sent to the office'); router.back(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const tone = { pending: 'warn', approved: 'info', rejected: 'crit', paid: 'ok' } as const;

  return (
    <Screen hero={<TopBar title={t('Expense claim')} onBack={() => router.back()} />}>
      <H1>{t('Expense claim')}</H1>
      <Muted>Paid something for the job or the vehicle? Take a photo of the receipt. The office approves it and pays you back.</Muted>
      <Card>
        <Muted>{t('Category')}</Muted>
        <Row wrap>{CATS.map((c) => <Pressable key={c} onPress={() => setCat(c)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: cat === c ? C.brand : '#ECEFF1' }}><Text style={{ color: cat === c ? '#fff' : C.ink, fontWeight: '600' }}>{c}</Text></Pressable>)}</Row>
        <Field label={`${t('Amount')} (SAR)`} value={amount} onChangeText={(v) => { setAmount(v); setErr(''); }} keyboardType="decimal-pad" />
        <Row between><Text style={{ color: C.ink }}>The receipt has no VAT</Text><Switch value={novat} onValueChange={setNovat} /></Row>
        <Field label={t('Note')} value={note} onChangeText={setNote} />
        {photo ? <Image source={{ uri: photo }} style={{ height: 160, borderRadius: 10, backgroundColor: C.line }} /> : null}
        <Btn title={photo ? t('Retake') : 'Take receipt photo'} onPress={() => setCam(true)} />
        {err ? <Text style={{ color: C.crit }}>{err}</Text> : null}
        <Btn big kind="primary" title={t('Send')} onPress={send} busy={busy} />
      </Card>
      {expenses.length ? <H2>My claims</H2> : null}
      {expenses.map((x) => (
        <Card key={x.id}>
          <Row between><Text style={{ fontWeight: '800', color: C.ink }}>SAR {x.amount.toFixed(2)} {'·'} {x.cat}</Text><Pill text={x.status === 'pending' ? 'Waiting for approval' : x.status} tone={tone[x.status]} /></Row>
          <Muted>{ago(x.at)}</Muted>
        </Card>
      ))}
      <CameraCapture visible={cam} title="Take receipt photo" onCancel={() => setCam(false)} onCapture={(u) => { setPhoto(u); setCam(false); setErr(''); }} />
    </Screen>
  );
}
