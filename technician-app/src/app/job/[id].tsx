import React, { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, isDemo } from '../../api';
import type { JobWork } from '../../api';
import { useApp } from '../../app-context';
import { Btn, Card, Empty, Field, H2, Icon, IconName, Muted, Pill, Row, TopBar } from '../../components/ui';
import { priPill, statusPill } from '../../components/pills';
import { CameraCapture } from '../../components/CameraCapture';
import { SignaturePad } from '../../components/SignaturePad';
import { hh, notify } from '../../util';
import { C, PRI, SHADOW } from '../../theme';

const STEPS: { icon: IconName; label: string }[] = [
  { icon: 'calendar', label: 'Assigned' },
  { icon: 'navigate', label: 'On the way' },
  { icon: 'construct', label: 'On site' },
  { icon: 'checkmark-circle', label: 'Done' },
];

function Stepper({ at, t }: { at: number; t: (s: string) => string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      {STEPS.map((s, i) => {
        const on = i <= at;
        return (
          <React.Fragment key={s.label}>
            <View style={{ alignItems: 'center', width: 62, gap: 4 }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: on ? C.brand : '#E6ECF0', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={on && i < at ? 'checkmark' : s.icon} size={18} color={on ? '#fff' : C.muted} />
              </View>
              <Text style={{ fontSize: 11, fontWeight: '700', color: on ? C.brand : C.muted, textAlign: 'center' }}>{t(s.label)}</Text>
            </View>
            {i < STEPS.length - 1 ? <View style={{ flex: 1, height: 3, marginTop: 17, backgroundColor: i < at ? C.brand : '#E6ECF0', borderRadius: 2 }} /> : null}
          </React.Fragment>
        );
      })}
    </View>
  );
}

function Block({ icon, title, badge, tone, locked, children }: { icon: IconName; title: string; badge?: string; tone?: 'ok' | 'warn' | 'mute'; locked?: boolean; children: React.ReactNode }) {
  return (
    <Card style={locked ? { opacity: 0.55 } : undefined}>
      <Row between>
        <Row gap={10}>
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={19} color={C.brand} /></View>
          <H2>{title}</H2>
        </Row>
        {badge ? <Pill text={badge} tone={tone ?? 'mute'} /> : null}
      </Row>
      {children}
    </Card>
  );
}

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { jobs, van, refresh, t, onDuty } = useApp();
  const ins = useSafeAreaInsets();
  const job = jobs.find((j) => j.id === id);
  const [busy, setBusy] = useState('');
  const [cam, setCam] = useState<'before' | 'after' | null>(null);
  const [scrollOn, setScrollOn] = useState(true);
  const [sig, setSig] = useState(job?.work.sigPath ?? '');
  const [signer, setSigner] = useState(job?.work.sigName ?? '');
  const [picker, setPicker] = useState(false);

  if (!job) return <View style={{ flex: 1, backgroundColor: C.bg }}><TopBar title={t('Jobs')} onBack={() => router.back()} /><Empty icon="alert-circle" title="Job not found" /></View>;
  const w = job.work;
  const locked = w.step < 2 || !!w.done;
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try { await fn(); await refresh(); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); } catch (e) { notify(t((e as Error).message)); } finally { setBusy(''); }
  };
  const save = (patch: Partial<JobWork>) => run('save', () => api.saveWork(job.id, patch));
  const here = async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') throw new Error('Allow location access, then try again.');
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy ?? undefined };
  };

  const startTravel = () => {
    if (!onDuty) { notify(t('Punch in before you start work.')); return; }
    void run('travel', () => api.startTravel(job.id));
  };
  const checkIn = () => run('checkin', async () => {
    let pos: { lat: number; lng: number; acc?: number };
    try { pos = await here(); } catch (e) {
      if (isDemo && job.lat != null && job.lng != null) pos = { lat: job.lat, lng: job.lng, acc: 15 }; else throw e;
    }
    await api.checkIn(job.id, pos);
  });
  const navigate = () => {
    const q = job.lat != null ? `${job.lat},${job.lng}` : encodeURIComponent(job.site + ' Jeddah');
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`);
  };
  const updateLocation = () => run('loc', async () => {
    const p = await here();
    await api.updateCustomerLocation(job.id, p.lat, p.lng);
    notify(t('Customer location updated. The office is notified.'));
  });

  const avail = (sku: string) => (van.find((v) => v.sku === sku)?.qty ?? 0) - w.parts.filter((p) => p.sku === sku).reduce((n, p) => n + p.q, 0);
  const addPart = (sku: string, mp?: string) => {
    if (avail(sku) <= 0) { notify(t('Out of stock in van')); return; }
    void save({ parts: [...w.parts, { sku, q: 1, mp }] });
  };
  const decPart = (sku: string) => {
    const i = [...w.parts].map((p) => p.sku).lastIndexOf(sku);
    if (i >= 0) void save({ parts: w.parts.filter((_, k) => k !== i) });
  };
  const mark = (no: string, v: 'ok' | 'replace', sku?: string) => {
    const cur = w.mp[no];
    const next = { ...w.mp };
    let parts = w.parts;
    if (cur === v) delete next[no]; else next[no] = v;
    if (cur === 'replace' && sku) { const i = parts.findIndex((p) => p.sku === sku && p.mp === no); if (i >= 0) parts = parts.filter((_, k) => k !== i); }
    if (v === 'replace' && cur !== 'replace' && sku && avail(sku) > 0) parts = [...parts, { sku, q: 1, mp: no }];
    void save({ mp: next, parts });
  };

  const missing = () => {
    const m: string[] = [];
    if (w.step < 2) m.push('Check in');
    const left = w.chk.filter((c) => !c).length;
    if (left) m.push(`${t('Checklist')} (${left})`);
    if (!w.before) m.push(t('Before photo'));
    if (!w.after) m.push(t('After photo'));
    if (!sig) m.push(t('Customer signature'));
    if (!signer.trim()) m.push(t('Name of person signing'));
    return m;
  };
  const complete = () => {
    const m = missing();
    if (m.length) { notify(t('Still needed'), m.join('\n')); return; }
    void run('done', async () => { await api.saveWork(job.id, { sigName: signer.trim(), sigPath: sig, sigAt: w.sigAt ?? Date.now() }); await api.complete(job.id); notify(t('Job completed')); router.back(); });
  };

  const stepAt = w.done ? 3 : w.step === 2 ? 2 : w.step;
  const chkDone = w.chk.filter(Boolean).length;
  const photosDone = (w.before ? 1 : 0) + (w.after ? 1 : 0);
  const parts = [...new Set(w.parts.map((p) => p.sku))];
  const left = missing().length;

  const photo = (kind: 'before' | 'after') => {
    const uri = w[kind];
    return (
      <Pressable disabled={locked} onPress={() => setCam(kind)} style={{ flex: 1, height: 130, borderRadius: 14, borderWidth: 2, borderStyle: uri ? 'solid' : 'dashed', borderColor: uri ? C.ok : C.line, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FAFB' }}>
        {uri && uri !== 'seed' ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} /> : uri ? <Icon name="checkmark-circle" size={36} color={C.ok} /> : <><Icon name="camera" size={30} color={C.brand} /><Text style={{ color: C.brand, fontWeight: '800', marginTop: 4 }}>{t(kind === 'before' ? 'Before photo' : 'After photo')}</Text></>}
        {uri ? <View style={{ position: 'absolute', bottom: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 }}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{t('Retake')}</Text></View> : null}
      </Pressable>
    );
  };

  const action = w.done
    ? <Btn big kind="ghost" icon="checkmark-circle" title={t('Job completed')} onPress={() => router.back()} />
    : w.step === 0 ? <Btn big kind="primary" icon="navigate" title={t('Start travel')} onPress={startTravel} busy={busy === 'travel'} />
    : w.step === 1 ? <Btn big kind="primary" icon="location" title={t('Check in at site')} onPress={checkIn} busy={busy === 'checkin'} />
    : <Btn big kind="primary" icon="checkmark-done" title={left ? `${t('Complete job')} (${left})` : t('Complete job')} onPress={complete} busy={busy === 'done'} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar title={job.id} onBack={() => router.back()} right={priPill(job.pri, t)} />
      <ScrollView scrollEnabled={scrollOn} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 130 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card stripe={PRI[job.pri]} style={{ paddingLeft: 20, gap: 10 }}>
          <Text style={{ fontSize: 21, fontWeight: '900', color: C.ink }}>{job.title}</Text>
          <Row gap={6}><Icon name="business-outline" size={17} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{job.cust}</Text></Row>
          <Row gap={6}><Icon name="location-outline" size={17} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{job.site}</Text></Row>
          <Row gap={6}><Icon name="hardware-chip-outline" size={17} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{job.asset} {'·'} {job.brand}</Text></Row>
          <Row gap={6}><Icon name="time-outline" size={17} color={C.muted} /><Text style={{ color: C.muted }}>{hh(job.start)} - {hh(job.start + job.dur)}</Text>{statusPill(job, t)}</Row>
          {job.description ? <Text style={{ color: C.ink, backgroundColor: '#F4F7F9', padding: 10, borderRadius: 10 }}>{job.description}</Text> : null}
          <Row gap={10}>
            <View style={{ flex: 1 }}><Btn icon="navigate-circle" title={t('Navigate')} onPress={navigate} /></View>
            {w.step >= 2 && !w.done ? <View style={{ flex: 1 }}><Btn icon="pin" title={t('Update location')} onPress={updateLocation} busy={busy === 'loc'} /></View> : null}
          </Row>
        </Card>

        <Card><Stepper at={stepAt} t={t} /></Card>

        {w.step < 2 && !w.done ? (
          <View style={{ flexDirection: 'row', gap: 10, backgroundColor: C.infoBg, padding: 12, borderRadius: 14, alignItems: 'center' }}>
            <Icon name="lock-closed" size={20} color={C.brand} />
            <Text style={{ color: C.brand, fontWeight: '700', flex: 1 }}>{t('Check in first to unlock the steps below.')}</Text>
          </View>
        ) : null}

        <Block icon="list" title={t('Checklist')} badge={`${chkDone}/${job.checklist.length}`} tone={chkDone === job.checklist.length ? 'ok' : 'warn'} locked={locked}>
          {job.checklist.map((item, i) => (
            <Pressable key={item} disabled={locked} onPress={() => { const c = [...w.chk]; c[i] = !c[i]; void save({ chk: c }); }} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 9 }}>
              <View style={{ width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: w.chk[i] ? C.ok : '#C9D4DA', backgroundColor: w.chk[i] ? C.ok : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                {w.chk[i] ? <Icon name="checkmark" size={18} color="#fff" /> : null}
              </View>
              <Text style={{ flex: 1, fontSize: 16, color: C.ink, textDecorationLine: w.chk[i] ? 'line-through' : 'none', opacity: w.chk[i] ? 0.6 : 1 }}>{item}</Text>
            </Pressable>
          ))}
        </Block>

        <Block icon="settings" title={t('Machine parts')} badge={`${Object.keys(w.mp).length}/${job.machineParts.length}`} tone="mute" locked={locked}>
          <Muted>{job.brand}</Muted>
          {job.machineParts.map((m) => (
            <View key={m.no} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
              <Row between>
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>{m.name}</Text><Muted>{m.no} {'·'} Qty {m.qty} {'·'} {m.sku ? `${avail(m.sku)} ${t('in van')}` : t('Not stocked')}</Muted></View>
              </Row>
              <Row gap={10}>
                <View style={{ flex: 1 }}><Btn icon="checkmark" title={t('OK')} kind={w.mp[m.no] === 'ok' ? 'primary' : 'default'} disabled={locked} onPress={() => mark(m.no, 'ok', m.sku)} /></View>
                <View style={{ flex: 1 }}><Btn icon="swap-horizontal" title={t('Replace')} kind={w.mp[m.no] === 'replace' ? 'danger' : 'default'} disabled={locked} onPress={() => mark(m.no, 'replace', m.sku)} /></View>
              </Row>
            </View>
          ))}
        </Block>

        <Block icon="cube" title={t('Parts used')} badge={String(w.parts.length)} tone="mute" locked={locked}>
          {parts.length === 0 ? <Muted>{t('No parts used yet.')}</Muted> : null}
          {parts.map((sku) => {
            const name = van.find((v) => v.sku === sku)?.name ?? sku;
            const n = w.parts.filter((p) => p.sku === sku).length;
            return (
              <Row key={sku} between style={{ paddingVertical: 4 }}>
                <Text style={{ flex: 1, color: C.ink, fontSize: 16, fontWeight: '600' }}>{name}</Text>
                <Row gap={6}>
                  <Pressable disabled={locked} onPress={() => decPart(sku)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#ECF0F3', alignItems: 'center', justifyContent: 'center' }}><Icon name="remove" size={22} /></Pressable>
                  <Text style={{ fontWeight: '900', fontSize: 18, minWidth: 26, textAlign: 'center', color: C.ink }}>{n}</Text>
                  <Pressable disabled={locked} onPress={() => addPart(sku)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={22} color="#fff" /></Pressable>
                </Row>
              </Row>
            );
          })}
          <Btn icon="add-circle" title={t('Add part')} onPress={() => setPicker((p) => !p)} disabled={locked} />
          {picker ? van.filter((v) => avail(v.sku) > 0).map((v) => (
            <Pressable key={v.sku} onPress={() => { addPart(v.sku); setPicker(false); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: C.ink, fontSize: 16 }}>{v.name}</Text><Text style={{ color: C.muted }}>{avail(v.sku)}</Text>
            </Pressable>
          )) : null}
        </Block>

        <Block icon="camera" title={t('Photos')} badge={`${photosDone}/2`} tone={photosDone === 2 ? 'ok' : 'warn'} locked={locked}>
          <Row gap={10}>{photo('before')}{photo('after')}</Row>
        </Block>

        <Block icon="create" title={t('Customer signature')} badge={sig && signer.trim() ? t('Signed') : undefined} tone="ok" locked={locked}>
          <Field label={t('Name of person signing')} value={signer} onChangeText={setSigner} editable={!locked} onEndEditing={() => { if (signer !== w.sigName) void save({ sigName: signer }); }} />
          {w.done ? null : (
            <>
              <SignaturePad value={sig} onDrawing={(d) => setScrollOn(!d)} onChange={(p) => { setSig(p); void save({ sigPath: p, sigAt: Date.now(), sigName: signer }); }} />
              <Row between><Muted>{t('Sign here')}</Muted><Btn icon="refresh" title={t('Clear')} onPress={() => { setSig(''); void save({ sigPath: undefined, sigAt: undefined }); }} disabled={locked} /></Row>
            </>
          )}
        </Block>

        <Block icon="document-text" title={t('Notes')} locked={locked}>
          <TextInput multiline editable={!locked} defaultValue={w.notes} onEndEditing={(e) => { void save({ notes: e.nativeEvent.text }); }} placeholder={t('Add a note for the office')} placeholderTextColor="#9AA9B1" style={{ minHeight: 84, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 16, backgroundColor: '#fff', textAlignVertical: 'top' }} />
        </Block>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.surface, paddingHorizontal: 16, paddingTop: 12, paddingBottom: ins.bottom + 12, borderTopLeftRadius: 24, borderTopRightRadius: 24, ...SHADOW, shadowOffset: { width: 0, height: -4 } }}>
        {action}
      </View>

      <CameraCapture
        visible={cam !== null}
        title={cam ? t(cam === 'before' ? 'Before photo' : 'After photo') : ''}
        onCancel={() => setCam(null)}
        onCapture={(uri) => { const k = cam; setCam(null); if (k) void save({ [k]: uri }); }}
      />
    </View>
  );
}
