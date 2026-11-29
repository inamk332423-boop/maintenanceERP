import React, { useEffect } from 'react';
import { Modal, StyleSheet, Text, Vibration, View } from 'react-native';
import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useApp } from '../app-context';
import { Btn } from './ui';
import { C } from '../theme';

/**
 * The strong alert: it covers the whole screen when the office assigns or changes a job, repeats a loud sound and a vibration
 * every few seconds until the technician confirms.
 */
export function AlertOverlay() {
  const { pending, ack, t } = useApp();
  const player = useAudioPlayer(require('../../assets/alarm.wav'));
  const a = pending.length ? pending[0] : null;

  useEffect(() => {
    if (!a) { Vibration.cancel(); return; }
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
    const ring = () => {
      try { player.seekTo(0); player.play(); } catch { /* sound is optional */ }
      Vibration.vibrate([0, 400, 150, 400, 150, 800]);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    };
    ring();
    const id = setInterval(ring, 6000);
    return () => { clearInterval(id); Vibration.cancel(); try { player.pause(); } catch { /* ignore */ } };
  }, [a?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return null;
  const strong = a.pri === 'urgent' || a.pri === 'high';
  const lines = a.body.split('\n');
  const head = lines[0].includes('·') && a.jobId ? a.jobId : '';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
      <View style={st.scrim}>
        <View style={[st.card, { borderTopColor: strong ? C.crit : C.brand }]}>
          <Text style={[st.bell, { color: strong ? C.crit : C.brand }]}>{a.kind === 'removed' ? '✖' : '🔔'}</Text>
          <Text style={st.kind}>{t(a.title).toUpperCase()}</Text>
          {head ? <Text style={st.id}>{head}</Text> : null}
          {strong ? <View style={st.pri}><Text style={st.priText}>{a.pri === 'urgent' ? t('URGENT') : t('HIGH PRIORITY')}</Text></View> : null}
          <View style={{ gap: 4 }}>{(head ? [lines[0].split(' · ').slice(1).join(' · '), ...lines.slice(1)] : lines).map((l, i) => <Text key={i} style={i ? st.sub : st.line}>{l}</Text>)}</View>
          {pending.length > 1 ? <Text style={st.more}>+{pending.length - 1}</Text> : null}
          <View style={{ gap: 8, alignSelf: 'stretch' }}>
            {a.jobId && a.kind !== 'removed' ? <Btn big kind="primary" title={t('Open the job')} onPress={() => { void ack(a.id); router.push('/job/' + a.jobId); }} /> : null}
            <Btn big title={a.jobId && a.kind !== 'removed' ? t('I got it') : 'OK'} onPress={() => { void ack(a.id); }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(19,36,44,0.82)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { backgroundColor: '#fff', borderRadius: 18, borderTopWidth: 8, padding: 22, alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  bell: { fontSize: 60 },
  kind: { fontSize: 15, letterSpacing: 1.4, fontWeight: '700', color: C.muted },
  id: { fontSize: 45, fontWeight: '800', color: C.ink },
  pri: { backgroundColor: C.crit, borderRadius: 99, paddingHorizontal: 14, paddingVertical: 4 },
  priText: { color: '#fff', fontWeight: '800', letterSpacing: 1 },
  line: { fontSize: 20, fontWeight: '600', color: C.ink, textAlign: 'center' },
  sub: { fontSize: 17, color: C.muted, textAlign: 'center' },
  more: { fontSize: 16, color: C.muted },
});
