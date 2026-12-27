const resolutionEvents = new Set([
  'ADDRESS_UPDATED',
  'REATTEMPT_SCHEDULED',
  'PAYMENT_MODE_CHANGED',
  'RTO_CONFIRMED'
]);

const rescueEvents = new Set([
  'ADDRESS_UPDATED',
  'REATTEMPT_SCHEDULED',
  'PAYMENT_MODE_CHANGED'
]);

const resolutionStatuses = new Set([
  'address_updated',
  'reattempt_scheduled',
  'prepaid_converted',
  'rto_confirmed'
]);

const rescueStatuses = new Set([
  'address_updated',
  'reattempt_scheduled',
  'prepaid_converted'
]);

const contactedEvents = new Set(['CUSTOMER_CONTACTED']);

export const metricDefinitions = {
  contacted: 'A shipment with at least one backend conversation or CUSTOMER_CONTACTED timeline event.',
  open: 'A shipment without a successful resolution outcome; human takeover remains open.',
  resolved: 'A shipment with an address update, reattempt, prepaid conversion, or RTO confirmation.',
  rescued: 'A shipment resolved by an address update, reattempt, or prepaid conversion; RTO is not rescued.',
  averageResolutionTime: 'Average time from NDR_CREATED to the first valid resolution event, for shipments with both timestamps.'
};

function shipmentEvents(shipment) {
  return Array.isArray(shipment.timeline)
    ? shipment.timeline.map((event) => typeof event === 'string'
        ? event
        : event?.event || event?.type
      )
    : [];
}

function normalizeStatus(status) {
  return String(status || '').trim().toLowerCase().replace(/\s+/g, '_');
}

function hasEvent(shipment, events) {
  return shipmentEvents(shipment).some((event) => events.has(event));
}

export function isResolvedShipment(shipment) {
  if (
    shipment.assignedToHuman ||
    shipment.assigned_to_human ||
    normalizeStatus(shipment.status) === 'human_takeover'
  ) {
    return false;
  }

  return hasEvent(shipment, resolutionEvents) ||
    resolutionStatuses.has(normalizeStatus(shipment.status));
}

function isRescuedShipment(shipment) {
  const events = shipmentEvents(shipment);
  if (
    normalizeStatus(shipment.status) === 'rto_confirmed' ||
    events.includes('RTO_CONFIRMED')
  ) {
    return false;
  }

  if (!isResolvedShipment(shipment)) return false;

  return events.some((event) => rescueEvents.has(event)) ||
    rescueStatuses.has(normalizeStatus(shipment.status));
}

function timestampValue(event) {
  if (typeof event?.timestamp !== 'string' || !event.timestamp.trim()) return null;
  const value = Date.parse(event.timestamp);
  return Number.isFinite(value) ? value : null;
}

function resolutionDuration(shipment) {
  const events = Array.isArray(shipment.timeline) ? shipment.timeline : [];
  const ndrCreatedTimes = events
    .filter((event) => (typeof event === 'string' ? event : event?.event || event?.type) === 'NDR_CREATED')
    .map(timestampValue)
    .filter((value) => value !== null);

  if (ndrCreatedTimes.length === 0) return null;
  const createdAt = Math.min(...ndrCreatedTimes);
  const resolutionTimes = events
    .filter((event) => resolutionEvents.has(typeof event === 'string' ? event : event?.event || event?.type))
    .map(timestampValue)
    .filter((value) => value !== null && value >= createdAt);

  if (resolutionTimes.length === 0) return null;
  return Math.min(...resolutionTimes) - createdAt;
}

export function calculateDashboardMetrics(shipments) {
  const uniqueShipments = new Map();
  for (const shipment of Array.isArray(shipments) ? shipments : []) {
    const awb = typeof shipment?.awb === 'string' ? shipment.awb.trim().toUpperCase() : '';
    if (awb && !uniqueShipments.has(awb)) uniqueShipments.set(awb, shipment);
  }

  const rows = Array.from(uniqueShipments.values());
  const resolved = rows.filter(isResolvedShipment).length;
  const rescued = rows.filter(isRescuedShipment).length;
  const resolutionDurations = rows
    .filter(isResolvedShipment)
    .map(resolutionDuration)
    .filter((duration) => duration !== null);

  return {
    total: rows.length,
    contacted: rows.filter((shipment) =>
      Number(shipment.conversationCount ?? shipment.conversation_count) > 0 ||
      hasEvent(shipment, contactedEvents)
    ).length,
    open: rows.length - resolved,
    resolved,
    rescued,
    rescueRate: rows.length ? rescued / rows.length * 100 : 0,
    averageResolutionTimeMs: resolutionDurations.length
      ? resolutionDurations.reduce((total, duration) => total + duration, 0) / resolutionDurations.length
      : null
  };
}
