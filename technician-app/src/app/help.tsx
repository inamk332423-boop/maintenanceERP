import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../api';
import type { HelpRequest, LibraryItem } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Empty, Field, H2, Muted, Pill, Row, Screen, Segmented, TopBar } from '../components/ui';
import { TranslateBox } from '../components/TranslateBox';
import { ago, notify } from '../util';
import { C } from '../theme';

const TOPICS = ['Technical problem', 'Parts or tools', 'Safety', 'Other'];

/** Help and experts: search the library, or ask an expert. An urgent request sounds an alarm for the expert. */
export default function Help() {
  const { t, jobs } = useApp();
  const { job: jobParam } = useLocalSearchParams<{ job?: string }>();
  const [tab, setTab] = useState<'lib' | 'ask'>(jobParam ? 'ask' : 'lib');
  const [q, setQ] = useState('');
  const [lib, setLib] = useState<LibraryItem[]>([]);
  const [open, setOpen] = useState('');
  const [reqs, setReqs] = useState<HelpRequest[]>([]);
  const [topic, setTopic] = useState(TOPICS[0]);
  const [job, setJob] = useState(jobParam ?? '');
  const [msg, setMsg] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState(false);

  const loadReqs = useCallback(() => api.helpRequests().then(setReqs).catch(() => {}), []);
  useEffect(() => { void loadReqs(); }, [loadReqs]);
  useEffect(() => { const h = setTimeout(() => { api.library(q).then(setLib).catch(() => {}); }, 200); return () => clearTimeout(h); }, [q]);

  const send = async () => {
    if (!msg.trim()) { notify(t('Write what you need help with.')); return; }
    setBusy(true);
    try {
      await api.askHelp({ topic, message: msg.trim(), jobId: job || undefined, urgent });
      if (urgent) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setMsg(''); setUrgent(false); await loadReqs();
      notify(urgent ? t('Sent. The expert is being alarmed.') : t('Sent to the expert.'));
    } catch (e) { notify((e as Error).message); } finally { setBusy(false); }
  };
  const chip = (on: boolean) => ({ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: on ? C.brand : '#ECEFF1' });

  return (
    <Screen hero={<TopBar title={t('Help and experts')} onBack={() => router.back()} />} refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await loadReqs(); setPull(false); }} tintColor={C.brand} />}>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'lib', label: t('Library') }, { value: 'ask', label: t('Ask an expert') }]} />
      {tab === 'lib' ? (
        <>
          <Field label={t('Search the library')} value={q} onChangeText={setQ} placeholder={t('Fault, part or machine')} />
          {lib.length === 0 ? <Empty icon="book" title={t('Nothing found')} text={t('Try another word, or ask an expert.')} /> : lib.map((a) => (
            <Pressable key={a.id} onPress={() => setOpen(open === a.id ? '' : a.id)}>
              <Card>
                <Row between><Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: C.ink }}>{a.title}</Text><Pill text={a.cat} tone="info" /></Row>
                {open === a.id ? <Text style={{ color: C.ink, fontSize: 16, lineHeight: 23 }}>{a.body}</Text> : null}
              </Card>
            </Pressable>
          ))}
          <Btn icon="help-buoy" title={t('Not found? Ask an expert')} onPress={() => { setMsg(q); setTab('ask'); }} />
        </>
      ) : (
        <>
          <Card>
            <H2>{t('Ask an expert')}</H2>
            <Muted>{t('About')}</Muted>
            <Row wrap>{TOPICS.map((x) => <Pressable key={x} onPress={() => setTopic(x)} style={chip(topic === x)}><Text style={{ color: topic === x ? '#fff' : C.ink, fontWeight: '700' }}>{t(x)}</Text></Pressable>)}</Row>
            <Muted>{t('Job sheet')} ({t('optional')})</Muted>
            <Row wrap>
              <Pressable onPress={() => setJob('')} style={chip(job === '')}><Text style={{ color: job === '' ? '#fff' : C.ink, fontWeight: '700' }}>{t('No job')}</Text></Pressable>
              {jobs.filter((j) => !j.work.done).map((j) => <Pressable key={j.id} onPress={() => setJob(j.id)} style={chip(job === j.id)}><Text style={{ color: job === j.id ? '#fff' : C.ink, fontWeight: '700' }}>{j.id}</Text></Pressable>)}
            </Row>
            <TranslateBox label={t('What do you need help with?')} value={msg} onChange={setMsg} minHeight={96} />
            <Row between>
              <View style={{ flex: 1, paddingRight: 10 }}><Text style={{ fontWeight: '800', color: urgent ? C.crit : C.ink, fontSize: 16 }}>{t('Urgent: sound the alarm for the expert')}</Text><Muted>{t('Use it when you are stuck on site or it is unsafe.')}</Muted></View>
              <Switch value={urgent} onValueChange={setUrgent} trackColor={{ true: C.crit }} />
            </Row>
            <Btn big kind={urgent ? 'danger' : 'primary'} icon={urgent ? 'alarm' : 'send'} title={t(urgent ? 'Send with alarm' : 'Send to the expert')} onPress={send} busy={busy} />
          </Card>
          <H2>{t('My questions')}</H2>
          {reqs.length === 0 ? <Muted>{t('No questions yet.')}</Muted> : reqs.map((r) => (
            <Card key={r.id} stripe={r.urgent && r.status === 'open' ? C.crit : r.status === 'answered' ? C.ok : C.warn}>
              <Row between><Text style={{ fontWeight: '800', color: C.ink, fontSize: 17 }}>{t(r.topic)}{r.jobId ? ` · ${r.jobId}` : ''}</Text><Pill text={t(r.status === 'answered' ? 'Answered' : 'Waiting for the expert')} tone={r.status === 'answered' ? 'ok' : 'warn'} /></Row>
              <Text style={{ color: C.ink, fontSize: 16 }}>{r.message}</Text>
              <Muted>{ago(r.at)}{r.urgent ? ` · ${t('Urgent')}` : ''}</Muted>
              {r.replies.map((p, i) => <View key={i} style={{ backgroundColor: C.okBg, borderRadius: 10, padding: 10 }}><Text style={{ fontWeight: '800', color: C.ok }}>{p.by}</Text><Text style={{ color: C.ink, fontSize: 16 }}>{p.text}</Text><Muted>{ago(p.at)}</Muted></View>)}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
