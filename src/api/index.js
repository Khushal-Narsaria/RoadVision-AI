// Picks the data source: the hosted API when VITE_API_URL is set at build
// time, otherwise the browser demo store (used for the GitHub Pages build).
import { createDemoApi } from './demoStore';
import { createHttpApi } from './http';

const url = import.meta.env.VITE_API_URL;
export const api = url ? createHttpApi(url) : createDemoApi();
export const isDemo = api.mode === 'demo';
