
const shipments = [
  {
    awb: 'DLV10001',
    customer_name: 'Ananya',
    phone: '******1234',
    language: 'English',
    reason_code: 'CUSTOMER_UNAVAILABLE',
    reason: 'Customer was unavailable',
    status: 'ndr_open',
    address: {
      line1: '12 MG Road',
      landmark: 'Near City Mall',
      city: 'Hyderabad',
      pincode: '500001'
    },
    payment_mode: 'COD',
    assigned_to_human: false,
    timeline: []
  },
  {
    awb: 'DLV10002',
    customer_name: 'Rahul',
    phone: '******5678',
    language: 'Hinglish',
    reason_code: 'WRONG_ADDRESS',
    reason: 'Incomplete delivery address',
    status: 'ndr_open',
    address: {
      line1: 'Flat 201',
      landmark: '',
      city: 'Hyderabad',
      pincode: '500034'
    },
    payment_mode: 'COD',
    assigned_to_human: false,
    timeline: []
  },
  {
    awb: 'DLV10003',
    customer_name: 'Priya',
    phone: '******9012',
    language: 'Tamil',
    reason_code: 'CUSTOMER_REFUSED',
    reason: 'Customer refused delivery',
    status: 'ndr_open',
    address: {
      line1: '45 Anna Nagar',
      landmark: 'Near Bus Stop',
      city: 'Chennai',
      pincode: '600040'
    },
    payment_mode: 'COD',
    assigned_to_human: false,
    timeline: []
  },
  {
    awb: 'DLV10004',
    customer_name: 'Arjun',
    phone: '******3456',
    language: 'Hindi',
    reason_code: 'CUSTOMER_UNREACHABLE',
    reason: 'Customer could not be reached',
    status: 'ndr_open',
    address: {
      line1: '8 Sector 15',
      landmark: 'Near Park',
      city: 'Gurugram',
      pincode: '122001'
    },
    payment_mode: 'COD',
    assigned_to_human: false,
    timeline: []
  }
];

const processedKeys = new Set();

function findShipment(awb) {
  const shipment = shipments.find((item) => item.awb === awb);

  if (!shipment) {
    throw new Error(`Shipment not found: ${awb}`);
  }

  return shipment;
}

function addTimeline(shipment, event, details = {}) {
  const descriptions = {
    NDR_CREATED: 'NDR created after a failed delivery attempt',
    CUSTOMER_CONTACTED: 'Customer contacted about the failed delivery',
    CONVERSATION_STARTED: 'Delivery rescue conversation started',
    ADDRESS_UPDATED: 'Corrected delivery address updated',
    REATTEMPT_SCHEDULED: 'Delivery reattempt scheduled',
    PAYMENT_MODE_CHANGED: 'COD order converted to prepaid',
    RTO_CONFIRMED: 'Return to origin confirmed by customer',
    CUSTOMER_OPTED_OUT: 'Customer opted out of delivery messages',
    HUMAN_TAKEOVER: 'Shipment assigned to a human operator',
    AI_RESUMED: 'Shipment released back to the AI agent'
  };

  shipment.timeline.push({
    event,
    description: descriptions[event] || event,
    details,
    timestamp: new Date().toISOString()
  });
}

function isDuplicate(key) {
  return processedKeys.has(key);
}

function saveKey(key) {
  processedKeys.add(key);
}

shipments.forEach((shipment) => {
  addTimeline(shipment, 'NDR_CREATED', { reason: shipment.reason });
});

export const mockTms = {
  async getNdrs(status = 'open') {
    return shipments
      .filter((shipment) => {
        if (status === 'all') return true;
        if (status === 'open') return shipment.status === 'ndr_open';
        return shipment.status !== 'ndr_open';
      })
      .map((shipment) => ({ ...shipment }));
  },

  async getNdrByAwb(awb) {
    return findShipment(awb);
  },

  async getShipment(awb) {
    return findShipment(awb);
  },

  async scheduleReattempt(awb, details, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    shipment.status = 'reattempt_scheduled';
    shipment.reattempt = { ...details };

    addTimeline(shipment, 'REATTEMPT_SCHEDULED', details);
    saveKey(idempotencyKey);

    return { success: true, shipment };
  },

  async updateAddress(awb, details, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    shipment.address = {
      ...shipment.address,
      ...details
    };

    addTimeline(shipment, 'ADDRESS_UPDATED', details);
    saveKey(idempotencyKey);

    return { success: true, shipment };
  },

  async switchToPrepaid(awb, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    shipment.payment_mode = 'prepaid';
    shipment.status = 'prepaid_converted';

    addTimeline(shipment, 'PAYMENT_MODE_CHANGED', {
      mode: 'prepaid'
    });

    saveKey(idempotencyKey);

    return { success: true, shipment };
  },

  async confirmRto(awb, reason, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    shipment.status = 'rto_confirmed';
    shipment.rto_reason = reason;

    addTimeline(shipment, 'RTO_CONFIRMED', { reason });
    saveKey(idempotencyKey);

    return { success: true, shipment };
  },

  async optOut(awb, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    shipment.opted_out = true;

    addTimeline(shipment, 'CUSTOMER_OPTED_OUT');
    saveKey(idempotencyKey);

    return { success: true, shipment };
  },

  async recordEvent(awb, event, details, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    addTimeline(shipment, event, details);
    saveKey(idempotencyKey);

    return { success: true, shipment };
  },

  async setHumanTakeover(awb, active, idempotencyKey) {
    const shipment = findShipment(awb);

    if (isDuplicate(idempotencyKey)) {
      return { success: true, duplicate: true, shipment };
    }

    if (active && shipment.assigned_to_human) {
      saveKey(idempotencyKey);
      return { success: true, duplicate: true, shipment };
    }

    if (!active && !shipment.assigned_to_human) {
      saveKey(idempotencyKey);
      return { success: true, duplicate: true, shipment };
    }

    if (active) {
      shipment.status_before_human_takeover = shipment.status || 'ndr_open';
      shipment.assigned_to_human = true;
      shipment.status = 'human_takeover';
      addTimeline(shipment, 'HUMAN_TAKEOVER');
    } else {
      shipment.assigned_to_human = false;
      shipment.status = shipment.status_before_human_takeover || 'ndr_open';
      delete shipment.status_before_human_takeover;
      addTimeline(shipment, 'AI_RESUMED');
    }

    saveKey(idempotencyKey);
    return { success: true, shipment };
  },

  async checkPincode(pincode) {
    const serviceable = [
      '500001',
      '500034',
      '600040',
      '122001'
    ].includes(String(pincode));

    return {
      pincode: String(pincode),
      serviceable
    };
  }
};
