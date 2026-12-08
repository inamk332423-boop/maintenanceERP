import { Platform } from 'react-native';
import * as Print from 'expo-print';

/** Turns the photo(s) of the original invoice into one PDF file, one photo per page. Returns the file address, or '' when this device cannot make it. */
export async function photosToPdf(photos: string[]): Promise<string> {
  if (!photos.length || Platform.OS === 'web') return '';
  const html = `<html><body style="margin:0">${photos.map((p) => `<div style="page-break-after:always;text-align:center"><img src="${p}" style="max-width:100%;max-height:1000px"/></div>`).join('')}</body></html>`;
  try { const { uri } = await Print.printToFileAsync({ html }); return uri; } catch { return ''; }
}
