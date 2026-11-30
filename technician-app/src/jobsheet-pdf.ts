import { Linking, Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Job, Session } from './api';
import { translate } from './i18n';
import { RATINGS } from './components/Rating';

const bi = (en: string) => { const ar = translate('ar', en); return ar !== en ? `${en} / ${ar}` : en; };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const when = (ms?: number) => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

export const isVisit = (j: Job) => j.type === 'Visit';
export const docTitle = (j: Job) => (isVisit(j) ? 'Initial visit report' : 'Job sheet');

/** The printable page. A visit report and a job sheet are different documents. */
export function jobSheetHtml(job: Job, s: Session, names: Record<string, string>): string {
  const w = job.work, v = w.visit, visit = isVisit(job);
  const row = (k: string, val: string) => `<tr><th>${esc(bi(k))}</th><td>${esc(val || '-')}</td></tr>`;
  const info = `<table class="g">${row('Job sheet', job.id)}${row('Date', when(w.doneAt ?? w.checkinAt ?? Date.now()))}${row('Customer name', job.cust)}${row('Customer', [job.custContact, job.custMobile].filter(Boolean).join(' · '))}${row('Site', job.site)}${row('Machine', `${job.asset} · ${job.brand}`)}${row('Technician', s.name + ' / ' + s.nameAr)}${row('Badge ID', s.badge)}${row('Mobile', s.mobile)}</table>`;
  let body = '';
  if (visit) {
    const cond: Record<string, string> = { good: 'Good', worn: 'Worn', faulty: 'Faulty' };
    body += `<h3>${esc(bi('Machine check'))}</h3><table class="l"><tr><th>${esc(bi('Machine parts'))}</th><th>${esc(bi('Status'))}</th></tr>${job.machineParts.map((m) => `<tr><td>${esc(m.name)}</td><td class="c-${v?.machine[m.no] ?? ''}">${esc(v?.machine[m.no] ? bi(cond[v.machine[m.no]]) : '-')}</td></tr>`).join('')}</table>`;
    body += `<h3>${esc(bi('Fault found'))}</h3><p><b>${esc(v?.faultType ?? '-')}</b></p><p>${esc(v?.fault ?? '-')}</p>`;
    body += `<h3>${esc(bi('Recommended action'))}</h3><p>${esc(v?.recommendation ?? '-')}</p>`;
    body += `<h3>${esc(bi('Machine needs'))}</h3><p><b>${esc(v?.verdict ? bi(v.verdict === 'repair' ? 'Needs repair' : 'Needs replacement') : '-')}</b></p><h3>${esc(bi('Parts needed'))}</h3><p>${v?.partsNeeded.length ? v.partsNeeded.map((p) => `${esc(p.name ?? names[p.sku] ?? p.sku)} × ${p.q}${p.action ? ' — ' + esc(bi(p.action === 'repair' ? 'Repair' : 'Replace')) : ''}`).join('<br>') : '-'}</p><p>${esc(bi('Estimated hours'))}: <b>${esc(v?.estHours ?? '-')}</b></p>`;
  } else {
    body += `<h3>${esc(bi('Checklist'))}</h3><table class="l">${job.checklist.map((c, i) => `<tr><td>${w.chk[i] ? '&#10003;' : '&#9744;'} ${esc(c)}</td></tr>`).join('')}</table>`;
    const reps = job.machineParts.filter((m) => w.mp[m.no]);
    if (reps.length) body += `<h3>${esc(bi('Machine parts'))}</h3><table class="l">${reps.map((m) => `<tr><td>${esc(m.name)}</td><td>${w.mp[m.no] === 'ok' ? esc(bi('OK')) : esc(bi('Replace'))}</td></tr>`).join('')}</table>`;
    const used = [...new Set(w.parts.map((p) => p.sku))];
    body += `<h3>${esc(bi('Parts used'))}</h3>${used.length ? `<table class="l">${used.map((k) => `<tr><td>${esc(names[k] ?? k)}</td><td>× ${w.parts.filter((p) => p.sku === k).length}</td></tr>`).join('')}</table>` : '<p>-</p>'}`;
    body += `<h3>${esc(bi('Notes'))}</h3><p>${esc(w.notes ?? '-')}</p>`;
  }
  const rate = RATINGS.find((r) => r.value === w.rating);
  const feedback = `<h3>${esc(bi('Customer feedback'))}</h3><p>${esc(bi('Rating'))}: <b>${esc(rate ? bi(rate.label) : '-')}</b></p><p>${esc(bi('Customer remarks'))}: ${esc(w.custRemarks ?? '-')}</p>`;
  const line = (k: string) => `<div class="ln"><span>${esc(bi(k))}</span><i></i></div>`;
  const sig = `<div class="sig"><div>${line('Customer name')}${line('Customer signature')}${line('Date')}</div><div>${line('Technician')}${line('Badge ID')}${line('Date')}</div></div>`;
  return `<html><head><meta charset="utf-8"><style>
  body{font-family:Arial,Helvetica,sans-serif;color:#13242C;padding:24px;font-size:13px}h1{font-size:22px;margin:0;color:#0B5E92}h3{margin:16px 0 4px;font-size:14px;border-bottom:2px solid #0B5E92;padding-bottom:3px}
  .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0B5E92;padding-bottom:10px;margin-bottom:10px}.g,.l{width:100%;border-collapse:collapse}.g th{text-align:left;width:34%;background:#F1F5F8}.g th,.g td,.l th,.l td{border:1px solid #CFD8DC;padding:6px 8px;vertical-align:top}.l th{background:#F1F5F8;text-align:left}
  .c-good{color:#17704A;font-weight:700}.c-worn{color:#8F4F00;font-weight:700}.c-faulty{color:#B3261E;font-weight:700}.sig{margin-top:26px;padding-top:10px;border-top:1px dashed #9AA9B1;display:grid;grid-template-columns:1fr 1fr;gap:36px}.ln{display:flex;align-items:flex-end;gap:8px;margin:20px 0}.ln i{flex:1;border-bottom:1px solid #13242C;height:14px}</style></head><body>
  <div class="top"><div><h1>${esc(bi(docTitle(job)))}</h1><div>ServicePro</div></div><div style="text-align:right"><b>${esc(job.id)}</b><br>${esc(when(Date.now()))}</div></div>${info}${body}${feedback}${sig}</body></html>`;
}

/** Opens the share sheet with the PDF. The technician picks WhatsApp (or email, or any app). On the web preview it opens the print dialog. */
export async function sharePdf(html: string, title: string) {
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}
export const printPdf = (html: string) => Print.printAsync({ html });

/** Saves the PDF on the phone: the share sheet offers Files, Downloads, Drive and so on. On the web preview the print dialog has Save as PDF. */
export async function downloadPdf(html: string, title: string) {
  if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}

/** Opens a WhatsApp chat with the customer, with a short message already typed. */
export function whatsappCustomer(job: Job, s: Session) {
  const digits = (job.custMobile ?? '').replace(/[^\d]/g, '');
  const msg = `${job.cust}\n${bi(docTitle(job))} ${job.id}\n${s.name} · ${s.badge}\n${s.mobile}`;
  return Linking.openURL(`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`);
}
