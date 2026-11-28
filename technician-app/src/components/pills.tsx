import React from 'react';
import type { Job } from '../api';
import { Pill } from './ui';

export const priPill = (p: Job['pri'], t: (s: string) => string) => (
  <Pill text={t(p === 'urgent' ? 'Urgent' : p === 'high' ? 'High' : 'Normal')} tone={p === 'urgent' ? 'crit' : p === 'high' ? 'warn' : 'mute'} icon={p === 'normal' ? undefined : 'alert-circle'} />
);

export const statusPill = (j: Job, t: (s: string) => string) => {
  const m = {
    assigned: ['Assigned', 'info', 'calendar'],
    enroute: ['On the way', 'info', 'navigate'],
    onsite: ['On site', 'ok', 'construct'],
    done: ['Done', 'ok', 'checkmark-circle'],
  } as const;
  const [txt, tone, icon] = m[j.status];
  return <Pill text={t(txt)} tone={tone} icon={icon} />;
};
