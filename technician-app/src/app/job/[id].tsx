import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, isDemo } from '../../api';
import type { CatalogItem, Condition, JobWork, Rating, VisitReport } from '../../api';
import { useApp } from '../../app-context';
import { Btn, Card, Empty, Field, H2, Icon, IconName, Muted, Pill, Row, TopBar } from '../../components/ui';
import { priPill, statusPill } from '../../components/pills';
import { CameraCapture } from '../../components/CameraCapture';
import { TranslateBox } from '../../components/TranslateBox';
import { RatingPicker, RATINGS } from '../../components/Rating';
import { docTitle, downloadPdf, isVisit, jobSheetHtml, printPdf, sharePdf, whatsappCustomer } from '../../jobsheet-pdf';
import { hh, notify } from '../../util';
import { C, PRI, SHADOW } from '../../theme';

const FAULT_TYPES = ['Electrical', 'Mechanical', 'Refrigerant', 'Cooling', 'Water', 'Other'];
const CONDS: { value: Condition; label: string; kind: 'primary' | 'default' | 'danger' }[] = [{ value: 'good', label: 'Good', kind: 'primary' }, { value: 'worn', label: 'Worn', kind: 'default' }, { value: 'faulty', label: 'Faulty', kind: 'danger' }];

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
              <Text style={{ fontSize: 12, fontWeight: '700', color: on ? C.brand : C.muted, textAlign: 'center' }}>{t(s.label)}</Text>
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
  const { jobs, van, refresh, t, onDuty, session } = useApp();
  const ins = useSafeAreaInsets();
  const job = jobs.find((j) => j.id === id);
  const [busy, setBusy] = useState('');
  const [cam, setCam] = useState<'before' | 'after' | null>(null);
  const [picker, setPicker] = useState(false);
  const [cat, setCat] = useState<CatalogItem[]>([]);
  const [rating, setRating] = useState<Rating | undefined>(job?.work.rating);
  const [remarks, setRemarks] = useState(job?.work.custRemarks ?? '');
  const [notes, setNotes] = useState(job?.work.notes ?? '');
  const [fault, setFault] = useState(job?.work.visit?.fault ?? '');
  const [reco, setReco] = useState(job?.work.visit?.recommendation ?? '');
  const [vpick, setVpick] = useState(false);
  const [vmore, setVmore] = useState(false);
  const [vrS, setVrS] = useState<VisitReport>(job?.work.visit ?? { machine: {}, partsNeeded: [], photos: [] });
  const vrRef = useRef(vrS);
  useEffect(() => { void api.catalog().then(setCat).catch(() => {}); }, []);

  if (!job) return <View style={{ flex: 1, backgroundColor: C.bg }}><TopBar title={t('Jobs')} onBack={() => router.back()} /><Empty icon="alert-circle" title="Job not found" /></View>;
  const w = job.work;
  const visit = isVisit(job);
  const vr = vrS;
  const names = Object.fromEntries([...cat.map((c) => [c.sku, c.name]), ...van.map((v) => [v.sku, v.name])]);
  // the visit report is kept here first, so quick taps on + and - never use an old copy
  const saveVisit = (p: Partial<VisitReport>) => { const next = { ...vrRef.current, ...p }; vrRef.current = next; setVrS(next); return save({ visit: next }); };
  const setQty = (sku: string, d: number) => { void saveVisit({ partsNeeded: vrRef.current.partsNeeded.map((x) => (x.sku === sku ? { ...x, q: Math.max(1, x.q + d) } : x)) }); };
  const setAction = (sku: string, a: 'repair' | 'replace') => { void saveVisit({ partsNeeded: vrRef.current.partsNeeded.map((x) => (x.sku === sku ? { ...x, action: x.action === a ? undefined : a } : x)) }); };
  const removePart = (sku: string) => { void saveVisit({ partsNeeded: vrRef.current.partsNeeded.filter((x) => x.sku !== sku) }); };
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

  const prepKeys = job.prep ? [...job.prep.parts.map((x) => 'p:' + x.name), ...job.prep.tools.map((x) => 't:' + x)] : [];
  const prepDone = w.prepChk ?? [];
  const prepLeft = prepKeys.filter((k) => !prepDone.includes(k)).length;
  const togglePrep = (k: string) => save({ prepChk: prepDone.includes(k) ? prepDone.filter((x) => x !== k) : [...prepDone, k] });
  const startTravel = () => {
    if (!onDuty) { notify(t('Punch in before you start work.')); return; }
    if (prepLeft > 0) { notify(t('Check all the parts and tools first.')); return; }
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
    if (visit) {
      const unchecked = job.machineParts.filter((mp) => !vr.machine[mp.no]).length;
      if (unchecked) m.push(`${t('Machine check')} (${unchecked})`);
      if (!vr.faultType) m.push(t('Fault type'));
      if (!fault.trim()) m.push(t('What is wrong'));
      if (!reco.trim()) m.push(t('Recommended action'));
      if (!w.before) m.push(t('Site photo'));
      if (!vr.verdict) m.push(t('Machine needs: repair or replace'));
    } else {
      if (!w.before) m.push(t('Before photo'));
      if (!w.after) m.push(t('After photo'));
    }
    if (!rating) m.push(t('Choose the customer rating'));
    if (!w.signedOnPaper) m.push(t('The customer signed the printed report'));
    return m;
  };
  const complete = () => {
    const m = missing();
    if (m.length) { notify(t('Still needed'), m.join('\n')); return; }
    void run('done', async () => { await api.saveWork(job.id, { rating, custRemarks: remarks, notes, ...(visit ? { visit: { ...vr, fault, recommendation: reco } } : {}) }); await api.complete(job.id); notify(t('Job completed')); });
  };

  const stepAt = w.done ? 3 : w.step === 2 ? 2 : w.step;
  const chkDone = w.chk.filter(Boolean).length;
  const photosDone = (w.before ? 1 : 0) + (w.after ? 1 : 0);
  const html = () => session ? jobSheetHtml({ ...job, work: { ...w, rating: rating ?? w.rating, custRemarks: remarks, notes, visit: visit ? { ...vr, fault, recommendation: reco } : w.visit } }, session, names) : '';
  const savePdf = () => { void downloadPdf(html(), t(docTitle(job))).catch((e) => notify(t((e as Error).message))); };
  const sendPdf = () => { void sharePdf(html(), t(docTitle(job))).catch((e) => notify(t((e as Error).message))); };
  const parts = [...new Set(w.parts.map((p) => p.sku))];
  const left = missing().length;

  const photo = (kind: 'before' | 'after') => {
    const uri = w[kind];
    return (
      <Pressable disabled={locked} onPress={() => setCam(kind)} style={{ flex: 1, height: 130, borderRadius: 14, borderWidth: 2, borderStyle: uri ? 'solid' : 'dashed', borderColor: uri ? C.ok : C.line, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FAFB' }}>
        {uri && uri !== 'seed' ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} /> : uri ? <Icon name="checkmark-circle" size={36} color={C.ok} /> : <><Icon name="camera" size={30} color={C.brand} /><Text style={{ color: C.brand, fontWeight: '800', marginTop: 4 }}>{t(kind === 'before' ? (visit ? 'Site photo' : 'Before photo') : 'After photo')}</Text></>}
        {uri ? <View style={{ position: 'absolute', bottom: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 }}><Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>{t('Retake')}</Text></View> : null}
      </Pressable>
    );
  };

  const action = w.done
    ? <Btn big kind="primary" icon="logo-whatsapp" title={t('Send on WhatsApp')} onPress={sendPdf} />
    : w.step === 0 ? <Btn big kind="primary" icon="navigate" title={prepLeft > 0 ? `${t('Check the list first')} (${prepLeft})` : t('Start travel')} onPress={startTravel} busy={busy === 'travel'} />
    : w.step === 1 ? <Btn big kind="primary" icon="location" title={t('Check in at site')} onPress={checkIn} busy={busy === 'checkin'} />
    : <Btn big kind="primary" icon="checkmark-done" title={left ? `${t('Complete job')} (${left})` : t('Complete job')} onPress={complete} busy={busy === 'done'} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TopBar title={job.id} onBack={() => router.back()} right={priPill(job.pri, t)} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 130 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card stripe={PRI[job.pri]} style={{ paddingLeft: 20, gap: 10 }}>
          {visit ? <Pill text={t('Initial visit')} tone="info" icon="search" /> : null}
          <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{job.title}</Text>
          <Row gap={6}><Icon name="business-outline" size={17} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{job.cust}{job.custContact ? ` · ${job.custContact}` : ''}</Text></Row>
          {job.custMobile ? <Row gap={6}><Icon name="call-outline" size={17} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }}>{job.custMobile}</Text></Row> : null}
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
        {!w.done ? <Btn icon="help-buoy" title={t('Ask an expert about this job')} onPress={() => router.push({ pathname: '/help', params: { job: job.id } })} /> : null}
        {job.prep && !w.done ? (
          <Card stripe={prepLeft ? C.warn : C.ok}>
            <Row between><H2>{t('Before you leave')}</H2><Pill text={prepLeft ? `${prepLeft} ${t('left to check')}` : t('Everything is ready')} tone={prepLeft ? 'warn' : 'ok'} /></Row>
            <Muted>{t('Check every part and tool is in the van before you drive to the site.')}</Muted>
            <Text style={{ fontWeight: '800', color: C.ink, marginTop: 6 }}>{t('Required parts')}</Text>
            {job.prep.parts.map((x) => {
              const k = 'p:' + x.name, on = prepDone.includes(k), inVan = x.sku ? (van.find((v) => v.sku === x.sku)?.qty ?? 0) : null;
              return (
                <Pressable key={k} disabled={w.step > 0} onPress={() => togglePrep(k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                  <Icon name={on ? 'checkbox' : 'square-outline'} size={26} color={on ? C.ok : C.muted} />
                  <View style={{ flex: 1 }}><Text style={{ color: C.ink, fontSize: 17, fontWeight: '600' }}>{x.name} {'×'} {x.qty}</Text>{inVan != null ? <Muted>{inVan >= x.qty ? `${t('In my van')} ${inVan}` : t('Not enough in my van. Request it from the warehouse.')}</Muted> : null}</View>
                </Pressable>
              );
            })}
            <Text style={{ fontWeight: '800', color: C.ink, marginTop: 6 }}>{t('Required tools')}</Text>
            {job.prep.tools.map((x) => {
              const k = 't:' + x, on = prepDone.includes(k);
              return (
                <Pressable key={k} disabled={w.step > 0} onPress={() => togglePrep(k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                  <Icon name={on ? 'checkbox' : 'square-outline'} size={26} color={on ? C.ok : C.muted} />
                  <Text style={{ flex: 1, color: C.ink, fontSize: 17, fontWeight: '600' }}>{x}</Text>
                </Pressable>
              );
            })}
            {w.step === 0 ? <Btn icon="cube" title={t('Request missing parts')} onPress={() => router.push('/request-stock')} /> : null}
          </Card>
        ) : null}

        {w.done ? (
          <Block icon="document-attach" title={t(visit ? 'Visit report PDF' : 'Job sheet PDF')} tone="ok" badge={t('Job completed')}>
            <Muted>{session?.name} {'·'} {t('Badge ID')} {session?.badge} {'·'} {session?.mobile}</Muted>
            <Btn big kind="primary" icon="logo-whatsapp" title={t('Send on WhatsApp')} onPress={sendPdf} />
            <Btn big icon="download" title={t('Download PDF')} onPress={savePdf} />
            <Row gap={10}>
              <View style={{ flex: 1 }}><Btn icon="print" title={t('Print')} onPress={() => { void printPdf(html()); }} /></View>
              <View style={{ flex: 1 }}><Btn icon="share-social" title={t('Share PDF')} onPress={sendPdf} /></View>
            </Row>
            {job.custMobile && session ? <Btn icon="chatbubbles" title={t('WhatsApp the customer')} onPress={() => { void whatsappCustomer(job, session); }} /> : null}
          </Block>
        ) : null}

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
              <Text style={{ flex: 1, fontSize: 18, color: C.ink, textDecorationLine: w.chk[i] ? 'line-through' : 'none', opacity: w.chk[i] ? 0.6 : 1 }}>{item}</Text>
            </Pressable>
          ))}
        </Block>

        {visit ? (
          <>
            <Block icon="search" title={t('Machine check')} badge={`${Object.keys(vr.machine).length}/${job.machineParts.length}`} tone={Object.keys(vr.machine).length === job.machineParts.length ? 'ok' : 'warn'} locked={locked}>
              <Muted>{job.brand}</Muted>
              {job.machineParts.map((m) => (
                <View key={m.no} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: 18 }}>{m.name}</Text>
                  <Row gap={8}>
                    {CONDS.map((c) => <View key={c.value} style={{ flex: 1 }}><Btn title={t(c.label)} kind={vr.machine[m.no] === c.value ? c.kind : 'default'} disabled={locked} onPress={() => { void saveVisit({ machine: { ...vr.machine, [m.no]: c.value } }); }} /></View>)}
                  </Row>
                </View>
              ))}
            </Block>
            <Block icon="bug" title={t('Fault found')} badge={vr.faultType} tone="warn" locked={locked}>
              <Muted>{t('Fault type')}</Muted>
              <Row wrap gap={8}>
                {FAULT_TYPES.map((f) => <Pressable key={f} disabled={locked} onPress={() => { void saveVisit({ faultType: f }); }} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 99, backgroundColor: vr.faultType === f ? C.brand : '#ECEFF1' }}><Text style={{ color: vr.faultType === f ? '#fff' : C.ink, fontWeight: '700', fontSize: 17 }}>{t(f)}</Text></Pressable>)}
              </Row>
              <TranslateBox label={t('What is wrong')} value={fault} onChange={setFault} onEnd={(v) => { void saveVisit({ fault: v }); }} editable={!locked} />
            </Block>
            <Block icon="clipboard" title={t('Recommended action')} badge={vr.verdict ? t(vr.verdict === 'repair' ? 'Needs repair' : 'Needs replacement') : undefined} tone={vr.verdict === 'replace' ? 'warn' : 'ok'} locked={locked}>
              <Muted>{t('What does the machine need?')}</Muted>
              <Row gap={10}>
                <View style={{ flex: 1 }}><Btn big icon="build" title={t('Needs repair')} kind={vr.verdict === 'repair' ? 'primary' : 'default'} disabled={locked} onPress={() => { void saveVisit({ verdict: 'repair' }); }} /></View>
                <View style={{ flex: 1 }}><Btn big icon="swap-horizontal" title={t('Needs replacement')} kind={vr.verdict === 'replace' ? 'danger' : 'default'} disabled={locked} onPress={() => { void saveVisit({ verdict: 'replace' }); }} /></View>
              </Row>
              <TranslateBox value={reco} onChange={setReco} onEnd={(v) => { void saveVisit({ recommendation: v }); }} editable={!locked} />
              <Muted>{t('Parts needed')} {'·'} {job.brand}</Muted>
              {vr.partsNeeded.map((p) => (
                <View key={p.sku} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
                  <Row between>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.ink, fontSize: 18, fontWeight: '700' }}>{p.name ?? names[p.sku] ?? p.sku}</Text>
                      <Muted>{p.no ?? p.sku}</Muted>
                    </View>
                    <Pressable disabled={locked} onPress={() => removePart(p.sku)} accessibilityRole="button" accessibilityLabel={t('Remove')} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: C.critBg, alignItems: 'center', justifyContent: 'center' }}><Icon name="trash" size={22} color={C.crit} /></Pressable>
                  </Row>
                  <Row between>
                    <Row gap={8}>
                      <Pressable disabled={locked || p.q <= 1} onPress={() => setQty(p.sku, -1)} accessibilityRole="button" accessibilityLabel="-" style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#ECF0F3', alignItems: 'center', justifyContent: 'center', opacity: p.q <= 1 ? 0.4 : 1 }}><Icon name="remove" size={24} /></Pressable>
                      <Text style={{ fontWeight: '900', fontSize: 22, minWidth: 30, textAlign: 'center', color: C.ink }}>{p.q}</Text>
                      <Pressable disabled={locked} onPress={() => setQty(p.sku, 1)} accessibilityRole="button" accessibilityLabel="+" style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={24} color="#fff" /></Pressable>
                    </Row>
                    <Row gap={8}>
                      <Pressable disabled={locked} onPress={() => setAction(p.sku, 'repair')} style={{ paddingHorizontal: 14, paddingVertical: 11, borderRadius: 99, backgroundColor: p.action === 'repair' ? C.brand : '#ECEFF1' }}><Text style={{ color: p.action === 'repair' ? '#fff' : C.ink, fontWeight: '800', fontSize: 15 }}>{t('Repair')}</Text></Pressable>
                      <Pressable disabled={locked} onPress={() => setAction(p.sku, 'replace')} style={{ paddingHorizontal: 14, paddingVertical: 11, borderRadius: 99, backgroundColor: p.action === 'replace' ? C.crit : '#ECEFF1' }}><Text style={{ color: p.action === 'replace' ? '#fff' : C.ink, fontWeight: '800', fontSize: 15 }}>{t('Replace')}</Text></Pressable>
                    </Row>
                  </Row>
                </View>
              ))}
              <Btn icon="add-circle" title={vpick ? t('Done') : t('Add part')} kind={vpick ? 'primary' : 'default'} onPress={() => { setVpick((v) => !v); setVmore(false); }} disabled={locked} />
              {vpick ? (
                <View>
                  <Muted>{t('Parts for this model')}: {job.brand}</Muted>
                  {job.machineParts.map((m) => {
                    const key = m.sku ?? m.no;
                    const have = vr.partsNeeded.find((x) => x.sku === key);
                    const st = cat.find((c) => c.sku === m.sku);
                    return (
                      <Pressable key={m.no} onPress={() => { if (have) setQty(key, 1); else void saveVisit({ partsNeeded: [...vrRef.current.partsNeeded, { sku: key, no: m.no, name: m.name, q: 1 }] }); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: C.ink, fontSize: 18, fontWeight: '700' }}>{m.name}</Text>
                          <Muted>{m.no} {'·'} {t('On the machine')} ×{m.qty}{st ? ` · ${t('In my van')} ${st.van} · ${t('Main warehouse')} ${st.main}` : ''}</Muted>
                        </View>
                        {have ? <Pill text={`✓ ${have.q}`} tone="ok" /> : <Icon name="add-circle" size={30} color={C.brand} />}
                      </Pressable>
                    );
                  })}
                  <Btn icon="list" title={t('Other parts')} onPress={() => setVmore((v) => !v)} />
                  {vmore ? cat.filter((c) => !job.machineParts.some((m) => m.sku === c.sku)).map((c) => {
                    const have = vr.partsNeeded.find((x) => x.sku === c.sku);
                    return (
                      <Pressable key={c.sku} onPress={() => { if (have) setQty(c.sku, 1); else void saveVisit({ partsNeeded: [...vrRef.current.partsNeeded, { sku: c.sku, name: c.name, q: 1 }] }); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={{ flex: 1 }}><Text style={{ color: C.ink, fontSize: 18 }}>{c.name}</Text><Muted>{c.sku} {'·'} {t('In my van')} {c.van} {'·'} {t('Main warehouse')} {c.main}</Muted></View>
                        {have ? <Pill text={`✓ ${have.q}`} tone="ok" /> : <Icon name="add-circle" size={30} color={C.brand} />}
                      </Pressable>
                    );
                  }) : null}
                </View>
              ) : null}
              <Field label={t('Estimated hours')} value={vr.estHours ?? ''} keyboardType="decimal-pad" editable={!locked} onChangeText={(v) => { void saveVisit({ estHours: v }); }} />
            </Block>
          </>
        ) : null}

        {visit ? null : <Block icon="settings" title={t('Machine parts')} badge={`${Object.keys(w.mp).length}/${job.machineParts.length}`} tone="mute" locked={locked}>
          <Muted>{job.brand}</Muted>
          {job.machineParts.map((m) => (
            <View key={m.no} style={{ gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
              <Row between>
                <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink, fontSize: 17 }}>{m.name}</Text><Muted>{m.no} {'·'} Qty {m.qty} {'·'} {m.sku ? `${avail(m.sku)} ${t('in van')}` : t('Not stocked')}</Muted></View>
              </Row>
              <Row gap={10}>
                <View style={{ flex: 1 }}><Btn icon="checkmark" title={t('OK')} kind={w.mp[m.no] === 'ok' ? 'primary' : 'default'} disabled={locked} onPress={() => mark(m.no, 'ok', m.sku)} /></View>
                <View style={{ flex: 1 }}><Btn icon="swap-horizontal" title={t('Replace')} kind={w.mp[m.no] === 'replace' ? 'danger' : 'default'} disabled={locked} onPress={() => mark(m.no, 'replace', m.sku)} /></View>
              </Row>
            </View>
          ))}
        </Block>}

        {visit ? null : <Block icon="cube" title={t('Parts used')} badge={String(w.parts.length)} tone="mute" locked={locked}>
          {parts.length === 0 ? <Muted>{t('No parts used yet.')}</Muted> : null}
          {parts.map((sku) => {
            const name = van.find((v) => v.sku === sku)?.name ?? sku;
            const n = w.parts.filter((p) => p.sku === sku).length;
            return (
              <Row key={sku} between style={{ paddingVertical: 4 }}>
                <Text style={{ flex: 1, color: C.ink, fontSize: 18, fontWeight: '600' }}>{name}</Text>
                <Row gap={6}>
                  <Pressable disabled={locked} onPress={() => decPart(sku)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#ECF0F3', alignItems: 'center', justifyContent: 'center' }}><Icon name="remove" size={22} /></Pressable>
                  <Text style={{ fontWeight: '900', fontSize: 20, minWidth: 26, textAlign: 'center', color: C.ink }}>{n}</Text>
                  <Pressable disabled={locked} onPress={() => addPart(sku)} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}><Icon name="add" size={22} color="#fff" /></Pressable>
                </Row>
              </Row>
            );
          })}
          <Btn icon="add-circle" title={t('Add part')} onPress={() => setPicker((p) => !p)} disabled={locked} />
          <Btn icon="list" title={t('Spare part list')} onPress={() => router.push('/spare-parts')} />
          {picker ? van.filter((v) => avail(v.sku) > 0).map((v) => (
            <Pressable key={v.sku} onPress={() => { addPart(v.sku); setPicker(false); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: C.ink, fontSize: 18 }}>{v.name}</Text><Text style={{ color: C.muted }}>{avail(v.sku)}</Text>
            </Pressable>
          )) : null}
        </Block>}

        <Block icon="camera" title={t('Photos')} badge={visit ? `${w.before ? 1 : 0}/1` : `${photosDone}/2`} tone={(visit ? !!w.before : photosDone === 2) ? 'ok' : 'warn'} locked={locked}>
          <Row gap={10}>{photo('before')}{visit ? null : photo('after')}</Row>
        </Block>

        <Block icon="happy" title={t('Customer feedback')} badge={rating ? t(RATINGS.find((r) => r.value === rating)!.label) : undefined} tone={rating === 'unsatisfied' ? 'warn' : 'ok'} locked={locked}>
          <Muted>{t('How was the service?')}</Muted>
          <RatingPicker value={rating} disabled={locked} t={t} onChange={(r) => { setRating(r); void save({ rating: r }); }} />
          <TranslateBox label={t('Customer remarks')} value={remarks} onChange={setRemarks} onEnd={(v) => { void save({ custRemarks: v }); }} editable={!locked} />
        </Block>

        <Block icon="create" title={t('Customer signature')} badge={w.signedOnPaper ? t('Signed') : undefined} tone="ok" locked={locked}>
          {w.done ? null : (
            <View style={{ backgroundColor: C.warnBg, borderRadius: 12, padding: 12, gap: 8 }}>
              <Text style={{ color: C.warn, fontWeight: '800', fontSize: 16 }}>{t('The customer must read and sign the printed report before you leave the site.')}</Text>
              <Btn icon="print" title={t('Print for signature')} onPress={() => { void printPdf(html()); }} />
              <Btn icon="download" title={t('Download PDF')} onPress={savePdf} />
            </View>
          )}
          <Pressable disabled={locked} onPress={() => { void save({ signedOnPaper: !w.signedOnPaper }); }} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 6 }}>
            <View style={{ width: 30, height: 30, borderRadius: 9, borderWidth: 2, borderColor: w.signedOnPaper ? C.ok : '#C9D4DA', backgroundColor: w.signedOnPaper ? C.ok : '#fff', alignItems: 'center', justifyContent: 'center' }}>
              {w.signedOnPaper ? <Icon name="checkmark" size={20} color="#fff" /> : null}
            </View>
            <Text style={{ flex: 1, fontSize: 17, color: C.ink, fontWeight: '700' }}>{t('The customer signed the printed report')}</Text>
          </Pressable>
        </Block>

        <Block icon="document-text" title={t('Notes')} locked={locked}>
          <TranslateBox value={notes} onChange={setNotes} onEnd={(v) => { void save({ notes: v }); }} editable={!locked} placeholder={t('Add a note for the office')} />
        </Block>

        {w.step >= 1 ? <Btn icon="receipt" title={t('Add expense')} onPress={() => router.push({ pathname: '/expense', params: { jobId: job.id } })} /> : null}
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.surface, paddingHorizontal: 16, paddingTop: 12, paddingBottom: ins.bottom + 12, borderTopLeftRadius: 24, borderTopRightRadius: 24, ...SHADOW, shadowOffset: { width: 0, height: -4 } }}>
        {action}
      </View>

      <CameraCapture
        visible={cam !== null}
        title={cam ? t(cam === 'before' ? (visit ? 'Site photo' : 'Before photo') : 'After photo') : ''}
        onCancel={() => setCam(null)}
        onCapture={(uri) => { const k = cam; setCam(null); if (k) void save({ [k]: uri }); }}
      />
    </View>
  );
}
