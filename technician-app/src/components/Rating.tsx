import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Rating } from '../api';
import { Icon, IconName } from './ui';
import { C } from '../theme';

export const RATINGS: { value: Rating; label: string; icon: IconName; color: string; bg: string }[] = [
  { value: 'happy', label: 'Happy', icon: 'happy', color: '#17704A', bg: '#E4F4EC' },
  { value: 'satisfied', label: 'Satisfied', icon: 'thumbs-up', color: '#245BC4', bg: '#E5EEFC' },
  { value: 'unsatisfied', label: 'Unsatisfied', icon: 'sad', color: '#B3261E', bg: '#FCE9E7' },
];

/** The customer picks how they feel about the service. Only the customer taps this, on the technician's phone. */
export function RatingPicker({ value, onChange, disabled, t }: { value?: Rating; onChange: (r: Rating) => void; disabled?: boolean; t: (s: string) => string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {RATINGS.map((r) => {
        const on = value === r.value;
        return (
          <Pressable key={r.value} disabled={disabled} onPress={() => onChange(r.value)} accessibilityRole="button" accessibilityLabel={t(r.label)}
            style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: 16, borderWidth: 2, borderColor: on ? r.color : C.line, backgroundColor: on ? r.bg : '#fff', opacity: disabled && !on ? 0.5 : 1 }}>
            <Icon name={r.icon} size={38} color={on ? r.color : '#8A9AA3'} />
            <Text style={{ fontWeight: '800', fontSize: 17, color: on ? r.color : C.muted }}>{t(r.label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
