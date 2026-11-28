import { createHttpApi } from './http';
import { mockApi } from './mock';
import type { Api } from './types';

const url = process.env.EXPO_PUBLIC_API_URL;

/** The real server when EXPO_PUBLIC_API_URL is set, otherwise the demo data kept on the phone. */
export const api: Api = url ? createHttpApi(url) : mockApi;
export const isDemo = !url;
export * from './types';
