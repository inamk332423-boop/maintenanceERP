import React, { useState } from 'react';
import { RefreshControl, Text } from 'react-native';
import { useApp } from '../../app-context';
import { Empty, Hero, Row, Screen, Segmented } from '../../components/ui';
import { MenuButton } from '../../components/Drawer';
import { JobCard } from '../../components/JobCard';
import { C } from '../../theme';

export default function Jobs() {
  const { jobs, refresh, t } = useApp();
  const [f, setF] = useState<'open' | 'done' | 'all'>('open');
  const [busy, setBusy] = useState(false);
  const list = jobs.filter((j) => (f === 'all' ? true : f === 'done' ? j.status === 'done' : j.status !== 'done'));
  const pull = async () => { setBusy(true); try { await refresh(); } finally { setBusy(false); } };
  return (
    <Screen
      hero={<Hero compact><Row between><Row gap={12}><MenuButton /><Text style={{ color: '#fff', fontSize: 28, fontWeight: '900' }}>{t('Jobs')}</Text></Row><Text style={{ color: 'rgba(255,255,255,0.85)', fontWeight: '700' }}>{jobs.filter((j) => j.status !== 'done').length} {t('open')}</Text></Row></Hero>}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={pull} tintColor={C.brand} />}
    >
      <Segmented value={f} onChange={setF} options={[{ value: 'open', label: t('Open') }, { value: 'done', label: t('Done') }, { value: 'all', label: t('All') }]} />
      {list.length === 0 ? <Empty icon="construct" title={t('No jobs here')} text={t('Jobs the office assigns to you appear here.')} /> : null}
      {list.map((j) => <JobCard key={j.id} job={j} />)}
    </Screen>
  );
}
