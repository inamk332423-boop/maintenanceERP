import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { api, isDemo } from '../api';
import type { Lang3 } from '../api';
import { useApp } from '../app-context';
import { Btn, Muted, Row } from './ui';
import { C } from '../theme';

/**
 * A text box for notes. When someone writes in Urdu (or Arabic), the buttons below turn it into English,
 * Arabic or Urdu so the office and the customer can read it. "Use this text" puts the result in the box.
 */
export function TranslateBox({ label, value, onChange, placeholder, editable = true, minHeight = 84, onEnd }: { label?: string; value: string; onChange: (v: string) => void; placeholder?: string; editable?: boolean; minHeight?: number; onEnd?: (v: string) => void }) {
  const { t, lang } = useApp();
  const [res, setRes] = useState<{ to: Lang3; text: string } | null>(null);
  const [busy, setBusy] = useState<Lang3 | null>(null);
  const rtl = lang !== 'en';

  const go = async (to: Lang3) => {
    if (!value.trim()) return;
    setBusy(to);
    try { setRes({ to, text: await api.translate(value, to) }); } catch { setRes({ to, text: value }); } finally { setBusy(null); }
  };
  return (
    <View style={{ gap: 8 }}>
      {label ? <Text style={{ fontSize: 16, fontWeight: '700', color: C.muted }}>{label}</Text> : null}
      <TextInput
        multiline editable={editable} value={value} onChangeText={(v) => { onChange(v); setRes(null); }} onEndEditing={() => onEnd?.(value)} placeholder={placeholder} placeholderTextColor="#9AA9B1"
        style={{ minHeight, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 19, backgroundColor: '#fff', textAlignVertical: 'top', textAlign: rtl ? 'right' : 'left' }}
      />
      {editable ? (
        <Row wrap gap={8}>
          <Btn icon="language" title={t('To English')} onPress={() => go('en')} busy={busy === 'en'} disabled={!value.trim()} />
          <Btn icon="language" title={t('To Arabic')} onPress={() => go('ar')} busy={busy === 'ar'} disabled={!value.trim()} />
          <Btn icon="language" title={t('To Urdu')} onPress={() => go('ur')} busy={busy === 'ur'} disabled={!value.trim()} />
        </Row>
      ) : null}
      {res ? (
        <View style={{ backgroundColor: C.infoBg, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text style={{ fontSize: 19, color: C.ink, textAlign: res.to === 'en' ? 'left' : 'right' }}>{res.text}</Text>
          {isDemo ? <Muted>Demo translation: only common words are converted. The live server translates fully.</Muted> : null}
          <Btn kind="primary" icon="checkmark" title={t('Use this text')} onPress={() => { onChange(res.text); onEnd?.(res.text); setRes(null); }} />
        </View>
      ) : null}
    </View>
  );
}
