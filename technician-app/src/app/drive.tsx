import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { api } from '../api';
import type { DriveState } from '../api';
import { Btn, Card, Field, H2, Muted, Pill, Row, Screen, TopBar } from '../components/ui';
import { useApp } from '../app-context';
import { notify } from '../util';
import { C } from '../theme';

const stamp = (ts?: number) => (ts ? new Date(ts).toLocaleDateString('en-GB') + ' ' + new Date(ts).toLocaleTimeString('en-GB', { hour12: false }) : '-');

/** Two drivers in one car: ask to drive, approve the hand-over. The exact time (and place) of each switch is kept for fines. */
export default function Drive() {
  const { t } = useApp();
  const [d, setD] = useState<DriveState | null | undefined>(undefined);
  const [odo, setOdo] = useState('');
  const [busy, setBusy] = useState(false);
  const [pull, setPull] = useState(false);
  const load = useCallback(() => api.drive().then(setD).catch(() => setD(null)), []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<DriveState>) => {
    setBusy(true);
    try { setD(await fn()); } catch (e) { notify(t((e as Error).message)); } finally { setBusy(false); }
  };
  const approve = async (id: string) => {
    let loc: { lat: number; lng: number } | undefined;
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.granted) { const pos = await Location.getCurrentPositionAsync({}); loc = { lat: pos.coords.latitude, lng: pos.coords.longitude }; }
    } catch { /* the time is kept even if the place is not available */ }
    await run(() => api.respondDrive(id, true, parseInt(odo, 10) || undefined, loc));
    setOdo('');
  };

  const mine = d ? d.currentId === d.meId : false;
  const pend = d?.pending ?? null;
  return (
    <Screen hero={<TopBar title={t('Switch driver')} onBack={() => router.back()} />} refreshControl={<RefreshControl refreshing={pull} onRefresh={async () => { setPull(true); await load(); setPull(false); }} tintColor={C.brand} />}>
      {d === undefined ? null : d === null ? <Card><H2>{t('No second driver on this car')}</H2><Muted>{t('The office adds the second driver to the car.')}</Muted></Card> : (
        <>
          <Card stripe={mine ? C.ok : C.warn}>
            <Row between><H2>{d.plate}</H2><Pill text={t(mine ? 'You are driving' : 'You are not driving')} tone={mine ? 'ok' : 'warn'} /></Row>
            <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{d.currentName}</Text>
            <Muted>{t('Driving now')}{d.since ? ` · ${t('since')} ${stamp(d.since)}` : ''}</Muted>
          </Card>
          {pend && pend.to === d.meId ? (
            <Card><H2>{t('Waiting for')} {pend.fromName} {t('to approve')}</H2><Muted>{t('Requested')} {stamp(pend.reqAt)}</Muted><Btn title={t('Cancel request')} onPress={() => run(() => api.cancelDrive(pend.id))} busy={busy} /></Card>
          ) : pend && pend.from === d.meId ? (
            <Card stripe={C.warn}>
              <H2>{pend.toName} {t('asks to drive')}</H2>
              <Muted>{t('Requested')} {stamp(pend.reqAt)}. {t('Stop in a safe place before you hand over.')}</Muted>
              <Field label={`${t('Odometer reading')} (${t('optional')})`} value={odo} onChangeText={setOdo} keyboardType="number-pad" />
              <Btn big kind="primary" icon="checkmark" title={t('Approve and hand over')} onPress={() => approve(pend.id)} busy={busy} />
              <Btn title={t('Decline')} onPress={() => run(() => api.respondDrive(pend.id, false))} busy={busy} />
            </Card>
          ) : !mine ? <Btn big kind="primary" icon="car" title={t('Request to drive')} onPress={() => run(api.requestDrive)} busy={busy} /> : <Muted>{t('When your colleague asks to drive, you will approve it here.')}</Muted>}
          <H2>{t('Switches')}</H2>
          {d.swaps.filter((s) => s.status === 'approved').length ? d.swaps.filter((s) => s.status === 'approved').map((s) => (
            <Card key={s.id}><Text style={{ fontWeight: '800', color: C.ink, fontSize: 16 }}>{stamp(s.at)}</Text><Text style={{ color: C.ink }}>{s.fromName} {'→'} {s.toName}{s.odo ? ` · ${s.odo} km` : ''}</Text>{s.lat ? <Muted>{s.lat.toFixed(4)}, {s.lng?.toFixed(4)}</Muted> : null}</Card>
          )) : <Muted>{t('No switches yet.')}</Muted>}
        </>
      )}
    </Screen>
  );
}
