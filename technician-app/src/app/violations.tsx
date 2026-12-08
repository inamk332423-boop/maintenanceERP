import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import type { Violation } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Empty, H2, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { TranslateBox } from '../components/TranslateBox';
import { notify } from '../util';
import { C } from '../theme';

const stamp = (ts: number) => new Date(ts).toLocaleDateString('en-GB') + ' ' + new Date(ts).toLocaleTimeString('en-GB', { hour12: false });
const HOW: Record<Violation['how'], string> = { switch: 'From the driver switch record', log: 'From the vehicle log', owner: "The vehicle's regular driver", manual: 'Chosen by the office' };

/** Traffic fines given to this driver, with the exact time and why the office chose them. The driver can agree or say they were not driving. */
export default function Violations() {
  const { t } = useApp();
  const [list, setList] = useState<Violation[]>([]);
  const [why, setWhy] = useState<{ id: string; text: string } | null>(null);
  const [pull, setPull] = useState(false);
  const load = useCallback(() => api.violations().then(setList).catch(() => {}), []);
  useEffect(() => { void load(); }, [load]);
  const total = list.filter((v) => v.status === 'open' || v.status === 'disputed').reduce((s, v) => s + v.amount, 0);

  const respond = async (id: string, agree: boolean, reason?: string) => {
    try { setList(await api.respondViolation(id, agree, reason)); setWhy(null); if (!agree) notify(t('Sent to the office.')); } catch (e) { notify((e as Error).message); }
  };
  const pill = (v: Violation) => v.status === 'deducted' ? <Pill text={t('Deducted from salary')} tone="warn" /> : v.status === 'waived' ? <Pill text={t('Waived')} tone="mute" /> : v.status === 'disputed' ? <Pill text={t('Disputed')} tone="crit" /> : <Pill text={t(v.ack ? 'You agreed' : 'Open')} tone={v.ack ? 'info' : 'warn'} />;

  return (
    <Screen hero={<TopBar title={t('Violations and fines')} onBack={() => router.back()} />} refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await load(); setPull(false); }} tintColor={C.brand} />}>
      <Card stripe={total ? C.warn : C.ok}><Muted>{t('Open fines')}</Muted><Text style={{ fontSize: 32, fontWeight: '900', color: C.ink }}>SAR {total.toLocaleString('en-US')}</Text></Card>
      {list.length === 0 ? <Empty icon="shield-checkmark" title={t('No fines')} text={t('Traffic violations given to you appear here.')} /> : list.map((v) => (
        <Card key={v.id} stripe={v.status === 'open' ? C.warn : v.status === 'disputed' ? C.crit : undefined}>
          <Row between><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{t(v.type)} {'·'} SAR {v.amount}</Text>{pill(v)}</Row>
          <Text style={{ color: C.ink, fontSize: 16 }}>{v.plate} {'·'} {stamp(v.at)}</Text>
          <Muted>{t(HOW[v.how])}{v.ref ? ` · ${v.ref}` : ''}</Muted>
          {v.note ? <Text style={{ color: C.ink }}>{v.note}</Text> : null}
          {v.dispute ? <Muted>{t('Your reason')}: {v.dispute}</Muted> : null}
          {v.status === 'open' && why?.id === v.id ? (
            <View style={{ gap: 8 }}>
              <TranslateBox label={t('Why do you disagree?')} value={why.text} onChange={(x) => setWhy({ id: v.id, text: x })} minHeight={70} />
              <Btn kind="primary" title={t('Send')} onPress={() => (why.text.trim() ? respond(v.id, false, why.text.trim()) : notify(t('Write the reason first.')))} />
              <Btn title={t('Cancel')} onPress={() => setWhy(null)} />
            </View>
          ) : v.status === 'open' ? (
            <Row gap={10}>
              {!v.ack ? <View style={{ flex: 1 }}><Btn kind="primary" title={t('I was driving')} onPress={() => respond(v.id, true)} /></View> : null}
              <View style={{ flex: 1 }}><Btn title={t('I was not driving')} onPress={() => setWhy({ id: v.id, text: '' })} /></View>
            </Row>
          ) : null}
        </Card>
      ))}
      <H2>{t('How a fine is given')}</H2>
      <Muted>{t('The office finds who was driving at the exact time from the driver switch record. If it was not you, say so and the office checks.')}</Muted>
    </Screen>
  );
}
