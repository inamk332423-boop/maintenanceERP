import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import type { PettyCash, PettyKind } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H2, Muted, Pill, Row, Screen, Section, TopBar } from '../components/ui';
import { TranslateBox } from '../components/TranslateBox';
import { ago, notify } from '../util';
import { C } from '../theme';

const KINDS: { value: PettyKind; label: string }[] = [{ value: 'request', label: 'Petty cash request' }, { value: 'advance', label: 'Advance cash' }, { value: 'loan', label: 'Loan' }];

/** Petty cash: the cash you hold, requests for cash, advances and loans, and the weekly invoices you send to the office. */
export default function Petty() {
  const { t, jobs, refresh } = useApp();
  const [d, setD] = useState<PettyCash | null>(null);
  const [kind, setKind] = useState<PettyKind>('request');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [job, setJob] = useState('');
  const [months, setMonths] = useState('6');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState(false);
  const load = useCallback(() => api.pettyCash().then(setD).catch(() => {}), []);
  useEffect(() => { void load(); }, [load]);

  const send = async () => {
    const a = parseFloat(amount);
    if (!(a > 0)) { notify(t('Amount')); return; }
    if (!reason.trim()) { notify(t('Reason')); return; }
    setBusy(true);
    try {
      await api.requestPetty({ kind, amount: a, reason: reason.trim(), jobId: kind === 'request' && job ? job : undefined, months: kind === 'loan' ? Math.max(1, parseInt(months, 10) || 6) : undefined });
      setOpen(false); setAmount(''); setReason(''); await load(); notify(t('Waiting for the office'));
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const submitWeek = async () => { setBusy(true); try { await api.submitWeek(); await load(); await refresh(); notify(t('Sent to the office')); } catch (e) { notify((e as Error).message); } finally { setBusy(false); } };
  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: on ? C.brand : '#ECEFF1' });
  const tone = { pending: 'warn', paid: 'ok', rejected: 'crit' } as const;

  return (
    <Screen hero={<TopBar title={t('Petty cash')} onBack={() => router.back()} />} refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await load(); setPull(false); }} tintColor={C.brand} />}>
      {d ? (
        <>
          <Card stripe={d.wallet < 0 ? C.warn : C.ok}>
            <Row between><H2>{t('My petty cash')}</H2>{d.overdue ? <Pill text={t('Overdue')} tone="crit" icon="alert-circle" /> : null}</Row>
            <Text style={{ fontSize: 36, fontWeight: '900', color: C.ink }}>SAR {d.wallet.toLocaleString('en-US', { minimumFractionDigits: 2 })}</Text>
            <Muted>{t('Cash you hold, to spend on jobs')} {'·'} {t('Limit')} SAR {d.limit.toLocaleString('en-US')}</Muted>
            {d.loanBalance > 0 ? <Muted>{t('Loan balance')}: SAR {d.loanBalance.toLocaleString('en-US')} {'·'} {t('Instalment')} SAR {d.loanInstalment.toLocaleString('en-US')}</Muted> : null}
          </Card>

          {open ? (
            <Card>
              <H2>{t(KINDS.find((k) => k.value === kind)!.label)}</H2>
              <Row wrap>{KINDS.map((k) => <Pressable key={k.value} onPress={() => setKind(k.value)} style={chip(kind === k.value)}><Text style={{ color: kind === k.value ? '#fff' : C.ink, fontWeight: '700' }}>{t(k.label)}</Text></Pressable>)}</Row>
              <Field label={`${t('Amount')} (SAR)`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
              {kind === 'loan' ? <Field label={t('Monthly instalments')} value={months} onChangeText={setMonths} keyboardType="number-pad" /> : null}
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
              <Btn title={t('Cancel')} onPress={() => setOpen(false)} />
            </Card>
          ) : <Btn big kind="primary" icon="add-circle" title={t('Ask for cash, an advance or a loan')} onPress={() => setOpen(true)} />}

          <Card>
            <Row between><H2>{t('Weekly invoices')} {'·'} {d.week}</H2></Row>
            <Muted>{t('Submit by')} {d.deadline}</Muted>
            {d.unsubmitted.length ? d.unsubmitted.map((x) => (
              <Row key={x.id} between style={{ paddingVertical: 4 }}><Text style={{ flex: 1, color: C.ink, fontSize: 16 }}>{t(x.cat)}{x.jobId ? ` · ${x.jobId}` : ''}</Text><Text style={{ fontWeight: '800', color: C.ink }}>SAR {x.amount.toFixed(2)}</Text></Row>
            )) : <Muted>{t('No invoices waiting. Add expenses with a photo of the original invoice.')}</Muted>}
            {d.unsubmitted.length ? <Btn big kind="primary" icon="paper-plane" title={`${t("Submit this week's invoices")} (${d.unsubmitted.length})`} onPress={submitWeek} busy={busy} /> : null}
            {d.submitted ? <Pill text={`${d.submitted} ${t('Waiting for the office')}`} tone="warn" icon="time" /> : null}
            <Btn icon="receipt" title={t('Add expense')} onPress={() => router.push('/expense')} />
          </Card>

          <Section title={t('My requests')} />
          {d.requests.map((r) => (
            <Card key={r.id}>
              <Row between><Text style={{ fontWeight: '800', color: C.ink, fontSize: 17 }}>{r.id} {'·'} {t(KINDS.find((k) => k.value === r.kind)!.label)}</Text><Pill text={t(r.status === 'pending' ? 'Waiting for approval' : r.status === 'paid' ? 'Paid' : 'Rejected')} tone={tone[r.status]} /></Row>
              <Text style={{ color: C.ink, fontSize: 16 }}>SAR {(r.paidAmt ?? r.amount).toLocaleString('en-US')} {'·'} {r.reason}</Text>
              <Muted>{ago(r.at)}{r.jobId ? ` · ${r.jobId}` : ''}{r.kind === 'loan' && r.months ? ` · ${r.months} ${t('Monthly instalments')}` : ''}{r.why ? ` · ${r.why}` : ''}</Muted>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
