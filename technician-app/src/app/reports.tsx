import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import type { Job } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Empty, Muted, Pill, Row, Screen, Segmented, TopBar } from '../components/ui';
import { RATINGS } from '../components/Rating';
import { docTitle, isVisit, jobSheetHtml, sharePdf } from '../jobsheet-pdf';
import { notify } from '../util';
import { C } from '../theme';

/** Completed job sheets and initial visit reports. The technician reviews them here and sends the PDF again if needed. */
export default function Reports() {
  const { jobs, session, t } = useApp();
  const [f, setF] = useState<'all' | 'visit' | 'job'>('all');
  const done = jobs.filter((j) => j.work.done && (f === 'all' || (f === 'visit') === isVisit(j))).sort((a, b) => (b.work.doneAt ?? 0) - (a.work.doneAt ?? 0));

  const pdf = async (j: Job) => {
    if (!session) return;
    try {
      const cat = await api.catalog();
      await sharePdf(jobSheetHtml(j, session, Object.fromEntries(cat.map((c) => [c.sku, c.name]))), t(docTitle(j)));
    } catch (e) { notify((e as Error).message); }
  };

  return (
    <Screen hero={<TopBar title={t('Reports')} onBack={() => router.back()} />}>
      <Segmented value={f} onChange={setF} options={[{ value: 'all', label: t('All') }, { value: 'visit', label: t('Visit reports') }, { value: 'job', label: t('Job sheet') }]} />
      {done.length === 0 ? <Empty icon="document-text" title={t('No reports yet')} text={t('Completed jobs and visit reports appear here.')} /> : null}
      {done.map((j) => {
        const r = RATINGS.find((x) => x.value === j.work.rating);
        return (
          <Card key={j.id} stripe={isVisit(j) ? C.info : C.ok}>
            <Row between>
              <Text style={{ fontSize: 22, fontWeight: '900', color: C.brand }}>{j.id}</Text>
              <Row gap={6}>
                <Pill text={t(isVisit(j) ? 'Initial visit report' : 'Job sheet')} tone={isVisit(j) ? 'info' : 'ok'} icon={isVisit(j) ? 'search' : 'checkmark-circle'} />
                {r ? <Pill text={t(r.label)} tone={r.value === 'unsatisfied' ? 'crit' : 'ok'} icon={r.icon} /> : null}
              </Row>
            </Row>
            <Text style={{ fontSize: 19, fontWeight: '700', color: C.ink }}>{j.title}</Text>
            <Muted>{j.cust} {'·'} {j.site}</Muted>
            {isVisit(j) && j.work.visit?.verdict ? <Pill text={t(j.work.visit.verdict === 'repair' ? 'Needs repair' : 'Needs replacement')} tone={j.work.visit.verdict === 'repair' ? 'info' : 'warn'} icon={j.work.visit.verdict === 'repair' ? 'build' : 'swap-horizontal'} /> : null}
            {isVisit(j) && j.work.visit?.fault ? <View style={{ backgroundColor: '#F4F7F9', borderRadius: 10, padding: 10 }}><Text style={{ color: C.ink }}>{j.work.visit.faultType}: {j.work.visit.fault}</Text></View> : null}
            {j.work.custRemarks ? <Muted>{t('Customer remarks')}: {j.work.custRemarks}</Muted> : null}
            <Row gap={10}>
              <View style={{ flex: 1 }}><Btn icon="eye" title={t('Review')} onPress={() => router.push('/job/' + j.id)} /></View>
              <View style={{ flex: 1 }}><Btn icon="logo-whatsapp" kind="primary" title={t('Send on WhatsApp')} onPress={() => { void pdf(j); }} /></View>
            </Row>
          </Card>
        );
      })}
    </Screen>
  );
}
