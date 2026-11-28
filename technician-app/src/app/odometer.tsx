import React, { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, isDemo } from '../api';
import { useApp } from '../app-context';
import { Btn, Card, Field, H1, Muted, Screen, TopBar } from '../components/ui';
import { CameraCapture } from '../components/CameraCapture';
import { km as fmt, notify } from '../util';
import { C } from '../theme';

/** Punch in or out. The odometer photo can only be taken with the camera. */
export default function Odometer() {
  const { kind } = useLocalSearchParams<{ kind: 'in' | 'out' }>();
  const { attendance, session, refresh, t } = useApp();
  const [cam, setCam] = useState(false);
  const [photo, setPhoto] = useState('');
  const [reading, setReading] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inn = kind !== 'out';
  const last = attendance?.lastKm ?? 0;
  const lastOut = attendance?.lastOutKm ?? null;
  const n = parseInt(reading, 10);
  const since = inn && lastOut != null && !isNaN(n) && n >= lastOut ? n - lastOut : null;
  const allow = attendance?.allowKm ?? 10;

  const save = async () => {
    setErr('');
    if (!photo) { setErr(t('Take the odometer photo first')); return; }
    if (isNaN(n) || n < 0) { setErr(t('Enter the odometer reading')); return; }
    setBusy(true);
    try {
      const r = await api.punch(inn ? 'in' : 'out', n, photo);
      await refresh();
      router.back();
      if (r.misuseKm > 0) notify(`${t('You drove')} ${fmt(r.offDutyKm)} km`, `${t('This is more than the allowed distance. The office is told.')} (${allow} km)`);
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <Screen hero={<TopBar title={t(inn ? 'Start duty' : 'End duty')} onBack={() => router.back()} />}>
      <H1>{t(inn ? 'Start duty' : 'End duty')}</H1>
      <Muted>{t('Take a photo of the vehicle odometer, then check the reading.')} {session?.vehicle.plate}</Muted>
      {photo ? <Image source={{ uri: photo }} style={{ height: 200, borderRadius: 12, backgroundColor: C.line }} resizeMode="cover" /> : null}
      <Btn big kind="primary" title={photo ? t('Retake') : t('Take odometer photo')} onPress={() => setCam(true)} />
      {isDemo ? <Btn title="Use a sample photo (demo only)" onPress={() => { setPhoto('data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs='); setReading(String(last + (inn ? 3 : 62))); }} /> : null}
      <Card>
        <Field label={`${t('Odometer reading')} (km)`} value={reading} onChangeText={setReading} keyboardType="number-pad" placeholder={fmt(last)} error={err} />
        <Muted>{t('Last reading')}: {fmt(last)} km</Muted>
        {since != null ? (
          <View style={{ backgroundColor: since > allow ? C.warnBg : C.okBg, padding: 10, borderRadius: 10 }}>
            <Text style={{ color: since > allow ? C.warn : C.ok, fontWeight: '700' }}>{since} km {since > allow ? '- ' + t('This is more than the allowed distance. The office is told.') : ''}</Text>
          </View>
        ) : null}
      </Card>
      <Btn big kind="primary" title={t(inn ? 'Punch in' : 'Punch out')} onPress={save} busy={busy} />
      <Btn title={t('Cancel')} onPress={() => router.back()} />
      <CameraCapture visible={cam} title={t('Take odometer photo')} onCancel={() => setCam(false)} onCapture={(u) => { setPhoto(u); setCam(false); }} />
    </Screen>
  );
}
