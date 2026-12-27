import { tmsClient } from './tmsClient.js';
import { mockTms } from './mockTms.js';

export const tmsService =
  process.env.TMS_MODE === 'live'
    ? tmsClient
    : mockTms;