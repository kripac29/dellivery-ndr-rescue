import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateDashboardMetrics } from './dashboardMetrics.js';

test('calculates unique contacted, open, resolved, rescued, and timed shipments', () => {
  const shipments = [
    {
      awb: 'DLV10001',
      status: 'ndr_open',
      conversationCount: 1,
      timeline: [{ event: 'NDR_CREATED', timestamp: '2026-12-26T10:00:00Z' }]
    },
    {
      awb: 'DLV10002',
      status: 'human_takeover',
      assignedToHuman: true,
      timeline: [
        { event: 'NDR_CREATED', timestamp: '2026-12-26T10:00:00Z' },
        { event: 'ADDRESS_UPDATED', timestamp: '2026-12-26T10:02:00Z' },
        { event: 'HUMAN_TAKEOVER', timestamp: '2026-12-26T10:05:00Z' }
      ]
    },
    {
      awb: 'DLV10003',
      status: 'address_updated',
      timeline: [
        { event: 'REATTEMPT_SCHEDULED', timestamp: '2026-12-26T10:35:00Z' },
        { event: 'NDR_CREATED', timestamp: '2026-12-26T10:00:00Z' },
        { event: 'CUSTOMER_CONTACTED', timestamp: '2026-12-26T10:05:00Z' },
        { event: 'ADDRESS_UPDATED', timestamp: '2026-12-26T10:30:00Z' }
      ]
    },
    {
      awb: 'DLV10004',
      status: 'rto_confirmed',
      timeline: [
        { event: 'NDR_CREATED', timestamp: 'not-a-timestamp' },
        { event: 'PAYMENT_MODE_CHANGED', timestamp: '' },
        { event: 'RTO_CONFIRMED', timestamp: 'also-invalid' }
      ]
    },
    {
      awb: 'dlv10003',
      status: 'rto_confirmed',
      timeline: [{ event: 'RTO_CONFIRMED', timestamp: '2026-12-26T10:40:00Z' }]
    }
  ];

  assert.deepEqual(calculateDashboardMetrics(shipments), {
    total: 4,
    contacted: 2,
    open: 2,
    resolved: 2,
    rescued: 1,
    rescueRate: 25,
    averageResolutionTimeMs: 30 * 60 * 1000
  });
});

test('handles empty input and missing or invalid timestamps safely', () => {
  assert.deepEqual(calculateDashboardMetrics([]), {
    total: 0,
    contacted: 0,
    open: 0,
    resolved: 0,
    rescued: 0,
    rescueRate: 0,
    averageResolutionTimeMs: null
  });

  const metrics = calculateDashboardMetrics([{
    awb: 'DLV10005',
    status: 'reattempt_scheduled',
    timeline: [
      { event: 'NDR_CREATED', timestamp: '' },
      { event: 'REATTEMPT_SCHEDULED', timestamp: '2026-12-26T10:00:00Z' }
    ]
  }]);

  assert.equal(metrics.resolved, 1);
  assert.equal(metrics.rescued, 1);
  assert.equal(metrics.averageResolutionTimeMs, null);
});
