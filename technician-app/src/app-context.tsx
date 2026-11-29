import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { I18nManager, Platform } from 'react-native';
import { api } from './api';
import type { AlertItem, Attendance, Expense, Job, Session, StockRequest, VanItem } from './api';
import { Lang, isRtl, translate } from './i18n';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

type Ctx = {
  ready: boolean;
  session: Session | null;
  lang: Lang;
  t: (s: string) => string;
  setLang: (l: Lang) => Promise<void>;
  jobs: Job[];
  van: VanItem[];
  requests: StockRequest[];
  alerts: AlertItem[];
  attendance: Attendance | null;
  expenses: Expense[];
  pending: AlertItem[];
  unread: number;
  onDuty: boolean;
  refresh: () => Promise<void>;
  login: (u: string, p: string) => Promise<void>;
  logout: () => Promise<void>;
  ack: (id: string) => Promise<void>;
  markRead: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
};

async function setupNotifications() {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('jobs', {
        name: 'Job alerts', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 150, 400, 150, 800],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, sound: 'default', enableVibrate: true,
      });
    }
    const cur = await Notifications.getPermissionsAsync();
    if (!cur.granted) await Notifications.requestPermissionsAsync();
    if (Platform.OS !== 'web') {
      // Needs an EAS project id and a server that sends pushes (docs/API.md). Ignored when it is not set up yet.
      const tok = await Notifications.getExpoPushTokenAsync();
      await api.registerPush(tok.data);
    }
  } catch { /* the app still works with in-app alerts */ }
}

async function notifyLocal(a: AlertItem) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title: a.title, body: a.body, sound: true, priority: Notifications.AndroidNotificationPriority.MAX, data: { jobId: a.jobId } },
      trigger: Platform.OS === 'android' ? { channelId: 'jobs', seconds: 1 } as never : null,
    });
  } catch { /* ignore */ }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [lang, setLangState] = useState<Lang>('en');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [van, setVan] = useState<VanItem[]>([]);
  const [requests, setRequests] = useState<StockRequest[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [attendance, setAttendance] = useState<Attendance | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const notified = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const [j, v, r, a, at, ex] = await Promise.all([api.jobs(), api.vanStock(), api.stockRequests(), api.alerts(), api.attendance(), api.expenses()]);
    setJobs(j); setVan(v); setRequests(r); setAlerts(a); setAttendance(at); setExpenses(ex);
    a.filter((x) => !x.ack && !notified.current.has(x.id)).forEach((x) => { notified.current.add(x.id); void notifyLocal(x); });
  }, []);

  useEffect(() => {
    (async () => {
      const l = (await AsyncStorage.getItem('sp-lang')) as Lang | null;
      if (l) setLangState(l);
      const raw = await AsyncStorage.getItem('sp-session');
      if (raw) {
        const s = JSON.parse(raw) as Session;
        api.restore?.(s);
        setSession(s);
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!session) return;
    let live = true;
    void setupNotifications();
    refresh().catch(() => {});
    const id = setInterval(() => { if (live) api.alerts().then((a) => {
      setAlerts(a);
      const fresh = a.filter((x) => !x.ack && !notified.current.has(x.id));
      if (fresh.length) { fresh.forEach((x) => { notified.current.add(x.id); void notifyLocal(x); }); void refresh().catch(() => {}); }
    }).catch(() => {}); }, 8000);
    return () => { live = false; clearInterval(id); };
  }, [session, refresh]);

  const value = useMemo<Ctx>(() => ({
    ready, session, lang,
    t: (s: string) => translate(lang, s),
    setLang: async (l: Lang) => {
      setLangState(l); await AsyncStorage.setItem('sp-lang', l);
      const rtl = isRtl(l);
      if (I18nManager.isRTL !== rtl) { I18nManager.allowRTL(rtl); I18nManager.forceRTL(rtl); }
    },
    jobs, van, requests, alerts, attendance, expenses,
    pending: alerts.filter((a) => !a.ack),
    unread: alerts.filter((a) => !a.read).length,
    onDuty: !!attendance && attendance.sessions.length > 0 && !attendance.sessions[attendance.sessions.length - 1].out,
    refresh,
    login: async (u, p) => {
      const s = await api.login(u, p);
      await AsyncStorage.setItem('sp-session', JSON.stringify(s));
      notified.current = new Set();
      setSession(s);
    },
    logout: async () => {
      await api.logout().catch(() => {});
      await AsyncStorage.removeItem('sp-session');
      setSession(null); setJobs([]); setAlerts([]); setAttendance(null);
    },
    ack: async (id) => { await api.ackAlert(id); setAlerts((a) => a.map((x) => (x.id === id ? { ...x, ack: true, read: true } : x))); },
    markRead: async () => { await api.readAlerts(); setAlerts((a) => a.map((x) => ({ ...x, read: true }))); },
  }), [ready, session, lang, jobs, van, requests, alerts, attendance, expenses, refresh]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
