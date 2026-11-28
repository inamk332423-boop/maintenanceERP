import React, { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H1, Muted, Screen, TopBar } from '../components/ui';
import { CameraCapture } from '../components/CameraCapture';
import { notify, parseZatcaQr } from '../util';
import { C } from '../theme';

/** Add a supplier on site: scan the QR code on their invoice, or type the details. The office confirms it. */
export default function Supplier() {
  const { t } = useApp();
  const [f, setF] = useState({ name: '', nameAr: '', cr: '', vat: '', city: '', phone: '' });
  const [fromQr, setFromQr] = useState(false);
  const [scan, setScan] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setErr(''); };

  const onScan = (text: string) => {
    const q = parseZatcaQr(text);
    setScan(false);
    if (!q) { notify('This QR code is not a Saudi e-invoice code. Type the details instead.'); return; }
    setFromQr(true);
    setF((x) => ({ ...x, vat: q.vat, ...(/[؀-ۿ]/.test(q.name) ? { nameAr: q.name } : { name: q.name }) }));
  };
  const save = async () => {
    const vat = f.vat.replace(/\s/g, ''), cr = f.cr.replace(/\s/g, '');
    if (!f.name.trim() && !f.nameAr.trim()) { setErr('Enter the supplier name'); return; }
    if (cr && !/^\d{10}$/.test(cr)) { setErr('CR number must be 10 digits'); return; }
    if (vat && !/^3\d{13}3$/.test(vat)) { setErr('VAT number must be 15 digits starting and ending with 3'); return; }
    setBusy(true);
    try { await api.submitSupplier({ ...f, vat, cr, fromQr }); notify('Supplier sent to the office for review'); router.back(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Screen hero={<TopBar title={t('New supplier')} onBack={() => router.back()} />}>
      <H1>{t('New supplier')}</H1>
      <Muted>Scan the QR code on the supplier's invoice. The name and VAT number fill in by themselves.</Muted>
      <Btn big kind="primary" title="Scan the invoice QR code" onPress={() => setScan(true)} />
      <Card>
        <Field label="Supplier name (English)" value={f.name} onChangeText={set('name')} />
        <Field label="Supplier name (Arabic)" value={f.nameAr} onChangeText={set('nameAr')} style={{ textAlign: 'right' }} />
        <Field label="Phone" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
        <Field label="CR number" value={f.cr} onChangeText={set('cr')} keyboardType="number-pad" />
        <Field label="VAT number" value={f.vat} onChangeText={set('vat')} keyboardType="number-pad" />
        <Field label="City" value={f.city} onChangeText={set('city')} />
        {err ? <Text style={{ color: C.crit }}>{err}</Text> : null}
        <Btn big kind="primary" title={t('Send')} onPress={save} busy={busy} />
      </Card>
      <CameraCapture visible={scan} scan title="Scan the invoice QR code" onCancel={() => setScan(false)} onScan={onScan} />
    </Screen>
  );
}
