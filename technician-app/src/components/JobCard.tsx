import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Job } from '../api';
import { useApp } from '../app-context';
import { Card, Icon, Row } from './ui';
import { priPill, statusPill } from './pills';
import { hh } from '../util';
import { C, PRI } from '../theme';

/** One job in a list: job sheet number, time, title, customer and status. */
export function JobCard({ job: j }: { job: Job }) {
  const { t } = useApp();
  return (
    <Card onPress={() => router.push('/job/' + j.id)} stripe={j.status === 'done' ? C.ok : PRI[j.pri]} style={{ paddingLeft: 20, opacity: j.status === 'done' ? 0.82 : 1 }}>
      <Row between>
        <Row gap={10}>
          <Text style={{ color: C.brand, fontWeight: '900', fontSize: 19 }}>{j.id}</Text>
          <Row gap={4}><Icon name="time-outline" size={15} color={C.muted} /><Text style={{ color: C.muted, fontSize: 16 }}>{hh(j.start)} - {hh(j.start + j.dur)}</Text></Row>
        </Row>
        {j.pri !== 'normal' && j.status !== 'done' ? priPill(j.pri, t) : null}
      </Row>
      <Text style={{ fontSize: 19, fontWeight: '800', color: C.ink }}>{j.title}</Text>
      <Row gap={6}><Icon name="business-outline" size={15} color={C.muted} /><Text style={{ color: C.muted, flex: 1 }} numberOfLines={1}>{j.cust} {'·'} {j.site}</Text></Row>
      <Row between>{statusPill(j, t)}<Icon name="chevron-forward" size={20} color={C.muted} /></Row>
    </Card>
  );
}
