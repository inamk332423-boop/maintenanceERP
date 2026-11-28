import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../app-context';
import { isDemo } from '../api';
import { Btn, Card, Field, Icon, Muted } from '../components/ui';
import { C, R } from '../theme';

export default function Login() {
  const { session, login, t } = useApp();
  const ins = useSafeAreaInsets();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (session) return <Redirect href="/(tabs)" />;

  const go = async () => {
    setBusy(true); setErr('');
    try { await login(u, p); router.replace('/(tabs)'); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <LinearGradient colors={[C.brand, C.brandDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: ins.top + 56, paddingBottom: 70, alignItems: 'center', gap: 10, borderBottomLeftRadius: R.hero + 10, borderBottomRightRadius: R.hero + 10 }}>
        <View style={{ width: 92, height: 92, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="construct" size={50} color={C.brand} />
        </View>
        <Text style={{ color: '#fff', fontSize: 32, fontWeight: '900' }}>ServicePro</Text>
        <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 16 }}>{t('Technician')}</Text>
      </LinearGradient>
      <View style={{ paddingHorizontal: 20, marginTop: -40, gap: 14 }}>
        <Card style={{ padding: 20, gap: 14 }}>
          <Field label={t('Username')} value={u} onChangeText={setU} autoCapitalize="none" autoCorrect={false} />
          <Field label={t('Password')} value={p} onChangeText={setP} secureTextEntry onSubmitEditing={go} error={err} />
          <Btn big kind="primary" icon="log-in" title={t('Sign in')} onPress={go} busy={busy} disabled={!u || !p} />
        </Card>
        {isDemo ? <Muted style={{ textAlign: 'center' }}>Demo: ahmed, faisal, omar or khalid {'·'} Tech@123</Muted> : null}
      </View>
    </KeyboardAvoidingView>
  );
}
