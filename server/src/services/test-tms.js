
import { tmsService } from './tmsService.js';

const awb = 'DLV10001';

console.log('Before:', await tmsService.getShipment(awb));

const result = await tmsService.scheduleReattempt(
  awb,
  {
    date: '2026-12-28',
    slot: 'afternoon',
    note: 'Direct TMS write-back test'
  },
  'direct-test-001'
);

console.log('Write result:', result);
console.log('After:', await tmsService.getShipment(awb));
