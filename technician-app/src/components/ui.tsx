import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { C, R, SHADOW } from '../theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 20, color = C.ink }: { name: IconName; size?: number; color?: string }) => <Ionicons name={name} size={size} color={color} />;
const tap = () => { void Haptics.selectionAsync().catch(() => {}); };

/** A page. With `hero` the blue header sits at the very top and runs under the status bar. */
export function Screen({ children, hero, scroll = true, refreshControl, bottom }: { children?: React.ReactNode; hero?: React.ReactNode; scroll?: boolean; refreshControl?: React.ReactElement<any>; bottom?: React.ReactNode }) {
  const ins = useSafeAreaInsets();
  const body = <View style={{ padding: 16, gap: 14 }}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {scroll ? (
        <ScrollView refreshControl={refreshControl as never} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: hero ? 0 : ins.top + 6, paddingBottom: bottom ? 110 : 36 }} showsVerticalScrollIndicator={false}>
          {hero}
          {body}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, paddingTop: hero ? 0 : ins.top }}>{hero}{body}</View>
      )}
      {bottom}
    </View>
  );
}

/** The big blue header. */
export function Hero({ children, compact }: { children: React.ReactNode; compact?: boolean }) {
  const ins = useSafeAreaInsets();
  return (
    <LinearGradient colors={[C.brand, C.brandDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: ins.top + 14, paddingBottom: compact ? 22 : 30, paddingHorizontal: 18, borderBottomLeftRadius: R.hero, borderBottomRightRadius: R.hero, gap: 14 }}>
      {children}
    </LinearGradient>
  );
}

/** Top bar for pages opened from another page. */
export function TopBar({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: ins.top + 8, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: C.surface, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: C.line }}>
      <Pressable onPress={onBack} hitSlop={10} style={{ padding: 8 }} accessibilityRole="button" accessibilityLabel="Back"><Icon name="chevron-back" size={26} color={C.brand} /></Pressable>
      <Text style={{ flex: 1, fontSize: 18, fontWeight: '800', color: C.ink }} numberOfLines={1}>{title}</Text>
      {right}
    </View>
  );
}

export const H1 = ({ children, light }: { children: React.ReactNode; light?: boolean }) => <Text style={[s.h1, light && { color: '#fff' }]}>{children}</Text>;
export const H2 = ({ children }: { children: React.ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const Muted = ({ children, style, light }: { children: React.ReactNode; style?: object; light?: boolean }) => <Text style={[s.muted, light && { color: 'rgba(255,255,255,0.78)' }, style]}>{children}</Text>;

export function Section({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
      <H2>{title}</H2>
      {action ? <Pressable onPress={onAction} hitSlop={8}><Text style={{ color: C.brand, fontWeight: '700' }}>{action}</Text></Pressable> : null}
    </View>
  );
}

export function Card({ children, style, onPress, stripe }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void; stripe?: string }) {
  const body = (
    <View style={[s.card, style]}>
      {stripe ? <View style={{ position: 'absolute', left: 0, top: 12, bottom: 12, width: 5, borderRadius: 3, backgroundColor: stripe }} /> : null}
      {children}
    </View>
  );
  return onPress ? <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.985 : 1 }] }]}>{body}</Pressable> : body;
}

export function Btn({ title, onPress, kind = 'default', disabled, busy, icon, big, style }: { title: string; onPress: () => void; kind?: 'primary' | 'default' | 'danger' | 'ghost' | 'light'; disabled?: boolean; busy?: boolean; icon?: IconName; big?: boolean; style?: ViewStyle }) {
  const bg = kind === 'primary' ? C.brand : kind === 'danger' ? C.crit : kind === 'light' ? '#fff' : kind === 'ghost' ? 'transparent' : C.surface;
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : kind === 'light' ? C.brand : C.ink;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: kind === 'default' ? C.line : bg, minHeight: big ? 58 : 48, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, kind === 'primary' && SHADOW, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <>{icon ? <Icon name={icon} size={big ? 22 : 19} color={fg} /> : null}<Text style={[s.btnText, { color: fg, fontSize: big ? 17 : 15 }]}>{title}</Text></>}
    </Pressable>
  );
}

export function Pill({ text, tone = 'mute', icon }: { text: string; tone?: 'ok' | 'warn' | 'crit' | 'info' | 'mute' | 'onDark'; icon?: IconName }) {
  const m = { ok: [C.okBg, C.ok], warn: [C.warnBg, C.warn], crit: [C.critBg, C.crit], info: [C.infoBg, C.info], mute: ['#ECF0F3', C.muted], onDark: ['rgba(255,255,255,0.18)', '#fff'] }[tone];
  return (
    <View style={[s.pill, { backgroundColor: m[0] }]}>
      {icon ? <Icon name={icon} size={13} color={m[1]} /> : null}
      <Text style={[s.pillText, { color: m[1] }]}>{text}</Text>
    </View>
  );
}

export function Field({ label, error, ...p }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#9AA9B1" {...p} style={[s.input, error ? { borderColor: C.crit } : null, p.style]} />
      {error ? <Text style={{ color: C.crit, fontSize: 13 }}>{error}</Text> : null}
    </View>
  );
}

export function Row({ children, between, wrap, gap = 8, style }: { children: React.ReactNode; between?: boolean; wrap?: boolean; gap?: number; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, justifyContent: between ? 'space-between' : 'flex-start', flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

export function ProgressBar({ value, light }: { value: number; light?: boolean }) {
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: light ? 'rgba(255,255,255,0.25)' : C.line, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: 8, borderRadius: 4, backgroundColor: light ? '#fff' : C.brand }} />
    </View>
  );
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 36, paddingHorizontal: 24 }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={36} color={C.brand} /></View>
      <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink, textAlign: 'center' }}>{title}</Text>
      {text ? <Text style={{ color: C.muted, textAlign: 'center', fontSize: 14 }}>{text}</Text> : null}
    </View>
  );
}

/** A square shortcut on the home page. */
export function Tile({ icon, label, onPress, badge, tone = C.brand }: { icon: IconName; label: string; onPress: () => void; badge?: number; tone?: string }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s.tile, SHADOW, { transform: [{ scale: pressed ? 0.96 : 1 }] }]} accessibilityRole="button" accessibilityLabel={label}>
      <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: tone + '1A', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={24} color={tone} />
        {badge ? <View style={s.badge}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{badge}</Text></View> : null}
      </View>
      <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, textAlign: 'center' }} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: '#E6ECF0', borderRadius: 14, padding: 4 }}>
      {options.map((o) => (
        <Pressable key={o.value} onPress={() => { tap(); onChange(o.value); }} style={[{ flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' }, value === o.value && { backgroundColor: '#fff', ...SHADOW }]}>
          <Text style={{ fontWeight: '700', color: value === o.value ? C.brand : C.muted }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 26, fontWeight: '800', color: C.ink },
  h2: { fontSize: 18, fontWeight: '800', color: C.ink },
  muted: { fontSize: 14, color: C.muted },
  card: { backgroundColor: C.surface, borderRadius: R.card, padding: 16, gap: 8, ...SHADOW },
  btn: { borderRadius: R.btn, borderWidth: 1, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnText: { fontWeight: '800' },
  pill: { borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4 },
  pillText: { fontSize: 12, fontWeight: '800' },
  label: { fontSize: 13, fontWeight: '700', color: C.muted },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: C.ink },
  tile: { flex: 1, backgroundColor: C.surface, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 6, alignItems: 'center', gap: 8, minHeight: 100 },
  badge: { position: 'absolute', top: -6, right: -8, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.crit, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
