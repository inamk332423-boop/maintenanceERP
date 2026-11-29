import React, { useState } from 'react';
import { Image, Pressable, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H1, H2, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { CameraCapture } from '../components/CameraCapture';
import { TranslateBox } from '../components/TranslateBox';
import { ago, notify } from '../util';
import { C } from '../theme';

const CATS = ['Fuel', 'Food', 'Vehicle repair', 'Tools and materials', 'Parking and tolls', 'Other'];

/** Expense for a job sheet (fuel, food, other) with a photo of the original invoice. The office approves it, then it shows in the expenses book. */
export default function Expense() {
  const { expenses, jobs, refresh, t } = useApp();
  const { jobId } = useLocalSearchParams<{ jobId?: string }>();
  const [job, setJob] = useState<string>(jobId ?? '');
  const [source, setSource] = useState<'petty' | 'own'>('petty');
  const [cat, setCat] = useState(CATS[0]);
  const [amount, setAmount] = useState('');
  const [novat, setNovat] = useState(false);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const a = parseFloat(amount);
    if (!(a > 0)) { setErr('Enter the amount on the receipt'); return; }
    if (!photos.length) { setErr('Take a photo of the receipt'); return; }
    setBusy(true);
    try { await api.submitExpense({ cat, amount: a, novat, note, photo: photos[0], attachments: photos, jobId: job || undefined, source }); await refresh(); notify('Claim sent to the office'); router.back(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const tone = { pending: 'warn', approved: 'info', rejected: 'crit', paid: 'ok' } as const;
  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: on ? C.brand : '#ECEFF1' });

  return (
    <Screen hero={<TopBar title={t('Expense claim')} onBack={() => router.back()} />}>
      <H1>{t('Expense claim')}</H1>
      <Muted>Paid something for the job or the vehicle? Take a photo of the original invoice. The office approves it, then it is added to the expenses book and paid back to you.</Muted>
      <Card>
        <Muted>{t('Job sheet')}</Muted>
        <Row wrap>
          <Pressable onPress={() => setJob('')} style={chip(job === '')}><Text style={{ color: job === '' ? '#fff' : C.ink, fontWeight: '700' }}>{t('No job')}</Text></Pressable>
          {jobs.map((j) => <Pressable key={j.id} onPress={() => setJob(j.id)} style={chip(job === j.id)}><Text style={{ color: job === j.id ? '#fff' : C.ink, fontWeight: '700' }}>{j.id}</Text></Pressable>)}
        </Row>
        <Muted>{t('Paid with')}</Muted>
        <Row wrap>
          <Pressable onPress={() => setSource('petty')} style={chip(source === 'petty')}><Text style={{ color: source === 'petty' ? '#fff' : C.ink, fontWeight: '700' }}>{t('Petty cash')}</Text></Pressable>
          <Pressable onPress={() => setSource('own')} style={chip(source === 'own')}><Text style={{ color: source === 'own' ? '#fff' : C.ink, fontWeight: '700' }}>{t('My own money, pay me back')}</Text></Pressable>
        </Row>
        <Muted>{t('Category')}</Muted>
        <Row wrap>{CATS.map((c) => <Pressable key={c} onPress={() => setCat(c)} style={chip(cat === c)}><Text style={{ color: cat === c ? '#fff' : C.ink, fontWeight: '700' }}>{t(c)}</Text></Pressable>)}</Row>
        <Field label={`${t('Amount')} (SAR)`} value={amount} onChangeText={(v) => { setAmount(v); setErr(''); }} keyboardType="decimal-pad" />
        <Row between><Text style={{ color: C.ink, fontSize: 18 }}>The receipt has no VAT</Text><Switch value={novat} onValueChange={setNovat} /></Row>
        <TranslateBox label={t('Note')} value={note} onChange={setNote} minHeight={60} />
        <Muted>{t('Attach the original invoice')}</Muted>
        <Row wrap>
          {photos.map((p, i) => (
            <Pressable key={i} onPress={() => setPhotos((x) => x.filter((_, k) => k !== i))}>
              <Image source={{ uri: p }} style={{ width: 92, height: 92, borderRadius: 10, backgroundColor: C.line }} />
              <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 10, paddingHorizontal: 6 }}><Text style={{ color: '#fff', fontWeight: '800' }}>×</Text></View>
            </Pressable>
          ))}
        </Row>
        <Btn icon="camera" title={photos.length ? t('Add another') : t('Take photo')} onPress={() => setCam(true)} />
        {err ? <Text style={{ color: C.crit }}>{err}</Text> : null}
        <Btn big kind="primary" title={t('Send')} onPress={send} busy={busy} />
      </Card>
      {expenses.length ? <H2>{t('My claims')}</H2> : null}
      {expenses.map((x) => (
        <Card key={x.id}>
          <Row between><Text style={{ fontWeight: '800', color: C.ink }}>SAR {x.amount.toFixed(2)} {'·'} {t(x.cat)}</Text><Pill text={x.status === 'pending' ? t('Waiting for approval') : t(x.status)} tone={tone[x.status]} /></Row>
          <Muted>{ago(x.at)}{x.jobId ? ` · ${x.jobId}` : ''}{x.attachments && x.attachments.length > 1 ? ` · ${x.attachments.length} 📎` : ''}</Muted>
        </Card>
      ))}
      <CameraCapture visible={cam} title={t('Attach the original invoice')} onCancel={() => setCam(false)} onCapture={(u) => { setPhotos((x) => [...x, u]); setCam(false); setErr(''); }} />
    </Screen>
  );
}
