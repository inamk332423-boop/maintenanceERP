import React, { useState } from 'react';
import { Image, Pressable, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../api';
import type { InvoiceRead } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H1, H2, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { CameraCapture } from '../components/CameraCapture';
import { TranslateBox } from '../components/TranslateBox';
import { ago, notify } from '../util';
import { photosToPdf } from '../invoice-pdf';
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
  const [pdf, setPdf] = useState('');
  const [read, setRead] = useState<InvoiceRead | null>(null);
  const [reading, setReading] = useState(false);
  const [sup, setSup] = useState({ name: '', vat: '', invoiceNo: '', date: '' });
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  /** After each photo: make the PDF and read the invoice. The technician checks what was read. */
  const process = async (all: string[]) => {
    setReading(true); setErr('');
    try {
      const [p, r] = await Promise.all([photosToPdf(all), api.readInvoice(all)]);
      setPdf(p); setRead(r);
      setAmount(String(r.total)); setNovat(r.vat === 0); setCat(CATS.includes(r.cat) ? r.cat : 'Other');
      setSup({ name: r.supplier.name, vat: r.supplier.vat, invoiceNo: r.invoiceNo, date: r.date });
    } catch { setErr('The invoice could not be read. Enter the details by hand.'); } finally { setReading(false); }
  };

  const send = async () => {
    const a = parseFloat(amount);
    if (!photos.length) { setErr('Take a photo of the original invoice first'); return; }
    if (!(a > 0)) { setErr('Enter the amount on the receipt'); return; }
    setBusy(true);
    try {
      await api.submitExpense({ cat, amount: a, novat, note, photo: photos[0], attachments: photos, pdf: pdf || undefined, invoiceNo: sup.invoiceNo || undefined, invoiceDate: sup.date || undefined, supplierName: sup.name || undefined, supplierVat: sup.vat || undefined, supplierId: read?.supplierId, jobId: job || undefined, source });
      if (read && !read.known && sup.name.trim()) await api.submitSupplier({ name: sup.name.trim(), nameAr: read.supplier.nameAr, cr: read.supplier.cr, vat: sup.vat.trim(), city: read.supplier.city, phone: read.supplier.phone });
      await refresh(); notify(read && !read.known ? 'Claim sent. A new supplier was created from the invoice.' : 'Claim sent to the office'); router.back();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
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
        <Muted>{t('Original invoice')}</Muted>
        <Row wrap>
          {photos.map((p, i) => (
            <Pressable key={i} onPress={() => { const n = photos.filter((_, k) => k !== i); setPhotos(n); if (n.length) void process(n); else { setPdf(''); setRead(null); } }}>
              <Image source={{ uri: p }} style={{ width: 92, height: 92, borderRadius: 10, backgroundColor: C.line }} />
              <View style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 10, paddingHorizontal: 6 }}><Text style={{ color: '#fff', fontWeight: '800' }}>×</Text></View>
            </Pressable>
          ))}
        </Row>
        <Btn big={!photos.length} kind={photos.length ? 'default' : 'primary'} icon="camera" title={photos.length ? t('Add another page') : t('Take photo of the invoice')} onPress={() => setCam(true)} />
        {reading ? <Muted>{t('Making the PDF and reading the invoice...')}</Muted> : null}
        {pdf ? <Pill text={t('PDF ready')} tone="ok" icon="document" /> : null}
        {read ? (
          <View style={{ backgroundColor: read.known ? C.okBg : C.warnBg, borderRadius: 12, padding: 12, gap: 6 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 16 }}>{read.known ? t('Known supplier') : t('New supplier: it will be created from this invoice')}</Text>
            <Field label={t('Supplier')} value={sup.name} onChangeText={(v) => setSup({ ...sup, name: v })} />
            <Field label={t('VAT number')} value={sup.vat} onChangeText={(v) => setSup({ ...sup, vat: v })} keyboardType="number-pad" />
            <Row gap={10}>
              <View style={{ flex: 1 }}><Field label={t('Invoice number')} value={sup.invoiceNo} onChangeText={(v) => setSup({ ...sup, invoiceNo: v })} /></View>
              <View style={{ flex: 1 }}><Field label={t('Invoice date')} value={sup.date} onChangeText={(v) => setSup({ ...sup, date: v })} /></View>
            </Row>
            <Muted>{t('Check what was read. Fix anything that is wrong.')}</Muted>
          </View>
        ) : null}
        {photos.length ? (
          <>
            <Muted>{t('Category')}</Muted>
            <Row wrap>{CATS.map((c) => <Pressable key={c} onPress={() => setCat(c)} style={chip(cat === c)}><Text style={{ color: cat === c ? '#fff' : C.ink, fontWeight: '700' }}>{t(c)}</Text></Pressable>)}</Row>
            <Field label={`${t('Amount')} (SAR)`} value={amount} onChangeText={(v) => { setAmount(v); setErr(''); }} keyboardType="decimal-pad" />
            <Row between><Text style={{ color: C.ink, fontSize: 18 }}>The receipt has no VAT</Text><Switch value={novat} onValueChange={setNovat} /></Row>
            <TranslateBox label={t('Note')} value={note} onChange={setNote} minHeight={60} />
          </>
        ) : <Muted>{t('Take the photo first. The details are read from it.')}</Muted>}
        {err ? <Text style={{ color: C.crit }}>{err}</Text> : null}
        <Btn big kind="primary" title={t('Send')} onPress={send} busy={busy || reading} disabled={!photos.length} />
      </Card>
      {expenses.length ? <H2>{t('My claims')}</H2> : null}
      {expenses.map((x) => (
        <Card key={x.id}>
          <Row between><Text style={{ fontWeight: '800', color: C.ink }}>SAR {x.amount.toFixed(2)} {'·'} {t(x.cat)}</Text><Pill text={x.status === 'pending' ? t('Waiting for approval') : t(x.status)} tone={tone[x.status]} /></Row>
          <Muted>{ago(x.at)}{x.jobId ? ` · ${x.jobId}` : ''}{x.attachments && x.attachments.length > 1 ? ` · ${x.attachments.length} 📎` : ''}</Muted>
        </Card>
      ))}
      <CameraCapture visible={cam} title={t('Attach the original invoice')} onCancel={() => setCam(false)} onCapture={(u) => { const n = [...photos, u]; setPhotos(n); setCam(false); setErr(''); void process(n); }} />
    </Screen>
  );
}
