import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import { useApp } from '../app-context';
import { Card, Empty, H2, Muted, Pill, Row, Screen, Segmented, TopBar } from '../components/ui';
import { C } from '../theme';

type Per = '7' | '30' | 'all';

/** The parts the technician replaced on jobs: which are used most, and which keep being replaced on the same machine. */
export default function PartsUsed() {
  const { jobs, van, t } = useApp();
  const [per, setPer] = useState<Per>('30');
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { api.catalog().then((c) => setNames(Object.fromEntries(c.map((x) => [x.sku, x.name])))).catch(() => {}); }, []);

  const data = useMemo(() => {
    const cut = per === 'all' ? 0 : Date.now() - Number(per) * 864e5;
    const rows: Record<string, { sku: string; q: number; jobs: Set<string>; assets: Record<string, number> }> = {};
    jobs.forEach((j) => {
      const when = j.work.doneAt ?? j.work.checkinAt ?? 0;
      if (!j.work.parts.length || (cut && when && when < cut)) return;
      j.work.parts.forEach((p) => {
        const r = rows[p.sku] ?? (rows[p.sku] = { sku: p.sku, q: 0, jobs: new Set(), assets: {} });
        r.q += p.q; r.jobs.add(j.id); r.assets[j.asset] = (r.assets[j.asset] ?? 0) + p.q;
      });
    });
    const list = Object.values(rows).sort((a, b) => b.q - a.q);
    const avg = list.length ? list.reduce((s, r) => s + r.q, 0) / list.length : 0;
    return { list, total: list.reduce((s, r) => s + r.q, 0), avg, max: list[0]?.q ?? 1 };
  }, [jobs, per]);
  const nameOf = (sku: string) => names[sku] ?? van.find((v) => v.sku === sku)?.name ?? sku;

  return (
    <Screen hero={<TopBar title={t('Parts I replaced')} onBack={() => router.back()} />}>
      <Segmented value={per} onChange={setPer} options={[{ value: '7', label: t('7 days') }, { value: '30', label: t('30 days') }, { value: 'all', label: t('All time') }]} />
      <Card>
        <Row between>
          <View><Muted>{t('Parts replaced')}</Muted><Text style={{ fontSize: 30, fontWeight: '900', color: C.ink }}>{data.total}</Text></View>
          <View><Muted>{t('Different parts')}</Muted><Text style={{ fontSize: 30, fontWeight: '900', color: C.ink }}>{data.list.length}</Text></View>
        </Row>
      </Card>
      {data.list.length === 0 ? <Empty icon="cube" title={t('No parts replaced yet')} text={t('Parts you fit on jobs appear here.')} /> : (
        <>
          <H2>{t('Most used')}</H2>
          {data.list.map((r) => {
            const high = data.list.length > 2 && r.q >= 2 * data.avg && r.jobs.size >= 2;
            const rep = Object.values(r.assets).some((n) => n >= 2);
            return (
              <Card key={r.sku} stripe={high ? C.crit : rep ? C.warn : undefined}>
                <Row between><Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: C.ink }}>{nameOf(r.sku)}</Text><Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{'×'}{r.q}</Text></Row>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line }}><View style={{ height: 8, borderRadius: 4, backgroundColor: high ? C.crit : C.brand, width: `${Math.max(4, Math.round((r.q / data.max) * 100))}%` }} /></View>
                <Muted>{r.sku} {'·'} {r.jobs.size} {t('Jobs')}</Muted>
                <Row wrap>{high ? <Pill text={t('High use')} tone="crit" icon="alert-circle" /> : null}{rep ? <Pill text={t('Repeats on one machine')} tone="warn" icon="repeat" /> : null}</Row>
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
}
