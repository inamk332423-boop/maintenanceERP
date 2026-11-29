import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import type { PettyCash, PettyKind, PettyRequest } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H2, Muted, Pill, Row, Screen, Section, TopBar } from '../components/ui';
import { TranslateBox } from '../components/TranslateBox';
import { ago, notify } from '../util';
import { C } from '../theme';

const LABEL: Record<PettyKind, string> = { request: 'Petty cash request', advance: 'Salary advance', loan: 'Cash loan' };
const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2 });

/**
 * One screen, two separate displays: PETTY CASH (the cash you hold for jobs, with its own request button and weekly invoices)
 * and SALARY ADVANCE AND LOAN (money taken against your salary, with its own buttons and balances).
 */
export default function Petty() {
  const { t, jobs, refresh } = useApp();
  const [d, setD] = useState<PettyCash | null>(null);
  const [kind, setKind] = useState<PettyKind | null>(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [job, setJob] = useState('');
  const [months, setMonths] = useState('1');
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState(false);
  const load = useCallback(() => api.pettyCash().then(setD).catch(() => {}), []);
  useEffect(() => { void load(); }, [load]);

  const openForm = (k: PettyKind) => { setKind(k); setAmount(''); setReason(''); setJob(''); setMonths(k === 'loan' ? '6' : '1'); };
  const send = async () => {
    const a = parseFloat(amount);
    if (!kind) return;
    if (!(a > 0)) { notify(t('Amount')); return; }
    if (!reason.trim()) { notify(t('Reason')); return; }
    setBusy(true);
    try {
      await api.requestPetty({ kind, amount: a, reason: reason.trim(), jobId: kind === 'request' && job ? job : undefined, months: kind !== 'request' ? Math.max(1, parseInt(months, 10) || 1) : undefined });
      setKind(null); await load(); notify(t('Waiting for the office'));
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const submitWeek = async () => { setBusy(true); try { await api.submitWeek(); await load(); await refresh(); notify(t('Sent to the office')); } catch (e) { notify((e as Error).message); } finally { setBusy(false); } };
  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: on ? C.brand : '#ECEFF1' });
  const tone = { pending: 'warn', paid: 'ok', rejected: 'crit' } as const;

  const form = (
    <Card>
      <H2>{kind ? t(LABEL[kind]) : ''}</H2>
      <Field label={`${t('Amount')} (SAR)`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      {kind && kind !== 'request' ? <Field label={t('Monthly instalments')} value={months} onChangeText={setMonths} keyboardType="number-pad" /> : null}
      {kind === 'request' ? (
        <>
          <Muted>{t('Job sheet')}</Muted>
          <Row wrap>
            <Pressable onPress={() => setJob('')} style={chip(job === '')}><Text style={{ color: job === '' ? '#fff' : C.ink, fontWeight: '700' }}>{t('No job')}</Text></Pressable>
            {jobs.map((j) => <Pressable key={j.id} onPress={() => setJob(j.id)} style={chip(job === j.id)}><Text style={{ color: job === j.id ? '#fff' : C.ink, fontWeight: '700' }}>{j.id}</Text></Pressable>)}
          </Row>
        </>
      ) : null}
      <TranslateBox label={t('Reason')} value={reason} onChange={setReason} minHeight={64} />
      <Btn big kind="primary" icon="send" title={t('Send')} onPress={send} busy={busy} />
      <Btn title={t('Cancel')} onPress={() => setKind(null)} />
    </Card>
  );
  const list = (rs: PettyRequest[]) => rs.length ? rs.map((r) => (
    <Card key={r.id}>
      <Row between><Text style={{ fontWeight: '800', color: C.ink, fontSize: 17 }}>{r.id} {'·'} {t(LABEL[r.kind])}</Text><Pill text={t(r.status === 'pending' ? 'Waiting for approval' : r.status === 'paid' ? 'Paid' : 'Rejected')} tone={tone[r.status]} /></Row>
      <Text style={{ color: C.ink, fontSize: 16 }}>SAR {(r.paidAmt ?? r.amount).toLocaleString('en-US')} {'·'} {r.reason}</Text>
      <Muted>{ago(r.at)}{r.jobId ? ` · ${r.jobId}` : ''}{r.kind !== 'request' && r.months ? ` · ${r.months} ${t('Monthly instalments')}` : ''}{r.why ? ` · ${r.why}` : ''}</Muted>
    </Card>
  )) : <Muted>{t('No requests yet.')}</Muted>;

  return (
    <Screen hero={<TopBar title={t('Petty cash')} onBack={() => router.back()} />} refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await load(); setPull(false); }} tintColor={C.brand} />}>
      {d ? (
        <>
          <Section title={t('Petty cash')} />
          <Card stripe={d.wallet < 0 ? C.warn : C.ok}>
            <Row between><H2>{t('My petty cash')}</H2>{d.overdue ? <Pill text={t('Overdue')} tone="crit" icon="alert-circle" /> : null}</Row>
            <Text style={{ fontSize: 36, fontWeight: '900', color: C.ink }}>SAR {money(d.wallet)}</Text>
            <Muted>{t('Cash you hold, to spend on jobs')} {'·'} {t('Limit')} SAR {d.limit.toLocaleString('en-US')}</Muted>
          </Card>
          {kind === 'request' ? form : <Btn big kind="primary" icon="add-circle" title={t('Ask for petty cash')} onPress={() => openForm('request')} />}
          <Card>
            <H2>{t('Weekly invoices')} {'·'} {d.week}</H2>
            <Muted>{t('Submit by')} {d.deadline}</Muted>
            {d.unsubmitted.length ? d.unsubmitted.map((x) => (
              <Row key={x.id} between style={{ paddingVertical: 4 }}><Text style={{ flex: 1, color: C.ink, fontSize: 16 }}>{t(x.cat)}{x.jobId ? ` · ${x.jobId}` : ''}</Text><Text style={{ fontWeight: '800', color: C.ink }}>SAR {x.amount.toFixed(2)}</Text></Row>
            )) : <Muted>{t('No invoices waiting. Add expenses with a photo of the original invoice.')}</Muted>}
            {d.unsubmitted.length ? <Btn big kind="primary" icon="paper-plane" title={`${t("Submit this week's invoices")} (${d.unsubmitted.length})`} onPress={submitWeek} busy={busy} /> : null}
            {d.submitted ? <Pill text={`${d.submitted} ${t('Waiting for the office')}`} tone="warn" icon="time" /> : null}
            <Btn icon="receipt" title={t('Add expense')} onPress={() => router.push('/expense')} />
          </Card>
          {list(d.requests.filter((r) => r.kind === 'request'))}

          <Section title={t('Salary advance and loan')} />
          <Row gap={10}>
            <Card style={{ flex: 1 }} stripe={C.info}><Muted>{t('Salary advance')}</Muted><Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>SAR {money(d.advanceBalance)}</Text></Card>
            <Card style={{ flex: 1 }} stripe={C.warn}><Muted>{t('Cash loan')}</Muted><Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>SAR {money(d.loanBalance)}</Text></Card>
          </Row>
          {d.advanceInstalment + d.loanInstalment > 0 ? <Muted>{t('Deducted from the salary each month')}: SAR {money(d.advanceInstalment + d.loanInstalment)}</Muted> : null}
          {kind === 'advance' || kind === 'loan' ? form : (
            <Row gap={10}>
              <View style={{ flex: 1 }}><Btn icon="add-circle" title={t('Ask for a salary advance')} onPress={() => openForm('advance')} /></View>
              <View style={{ flex: 1 }}><Btn icon="add-circle" title={t('Ask for a loan')} onPress={() => openForm('loan')} /></View>
            </Row>
          )}
          {list(d.requests.filter((r) => r.kind !== 'request'))}
        </>
      ) : null}
    </Screen>
  );
}
