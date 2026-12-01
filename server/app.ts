import type { Express } from 'express';
import * as apiAppModule from '../api/_lib/app';

const modAny = apiAppModule as any;

const resolvedApp: Express =
  typeof modAny?.default === 'function'
    ? modAny.default
    : typeof modAny?.default?.default === 'function'
    ? modAny.default.default
    : modAny;

export const ADMIN_EMAIL: string =
  modAny?.ADMIN_EMAIL || modAny?.default?.ADMIN_EMAIL || 'martin.mbuco@gmail.com';

export default resolvedApp;
