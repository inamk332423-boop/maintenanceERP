import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../../app-context';
import { Btn, Card, Empty, Hero, Icon, IconName, Muted, Pill, Row, Screen } from '../../components/ui';
import { MenuButton } from '../../components/Drawer';
import { ago } from '../../util';
import { C } from '../../theme';

const KIND: Record<string, { icon: IconName; color: string }> = {
  assigned: { icon: 'briefcase', color: C.brand },
  changed: { icon: 'swap-horizontal', color: C.warn },
  removed: { icon: 'close-circle', color: C.crit },
  parts: { icon: 'cube', color: C.ok },
};

export default function Alerts() {
  const { alerts, unread, markRead, ack, t } = useApp();
  return (
    <Screen hero={<Hero compact><Row between><Row gap={12}><MenuButton /><Text style={{ color: '#fff', fontSize: 28, fontWeight: '900' }}>{t('Alerts')}</Text></Row>{unread ? <Btn kind="light" title={t('Mark all as read')} onPress={() => { void markRead(); }} /> : null}</Row></Hero>}>
      {alerts.length === 0 ? <Empty icon="notifications-off" title={t('No alerts yet')} text={t('New jobs assigned to you by the office appear here.')} /> : null}
      {alerts.map((a) => {
        const k = KIND[a.kind] ?? KIND.assigned;
        return (
          <Card key={a.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: k.color + '1A', alignItems: 'center', justifyContent: 'center' }}><Icon name={k.icon} size={22} color={k.color} /></View>
            <View style={{ flex: 1, gap: 4 }}>
              <Row between>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 16, flex: 1 }}>{t(a.title)}</Text>
                {a.read ? null : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.brand }} />}
              </Row>
              {a.body.split('\n').map((l, i) => <Text key={i} style={{ color: i ? C.muted : C.ink, fontSize: i ? 14 : 15 }}>{l}</Text>)}
              <Muted>{ago(a.at)}</Muted>
              <Row wrap style={{ marginTop: 4 }}>
                {a.jobId && a.kind !== 'removed' ? <Btn kind="primary" icon="arrow-forward" title={t('Open the job')} onPress={() => { void ack(a.id); router.push('/job/' + a.jobId); }} /> : null}
                {a.ack ? <Pill text={t('Confirmed')} tone="ok" icon="checkmark-circle" /> : <Btn title={t('I got it')} onPress={() => { void ack(a.id); }} />}
              </Row>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
