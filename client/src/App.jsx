
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Truck,
  Search,
  RefreshCw,
  MessageCircle,
  Clock,
  CheckCircle,
  UserRound,
  ArrowUpRight,
  ShieldCheck
} from 'lucide-react';
import {
  calculateDashboardMetrics,
  isResolvedShipment,
  metricDefinitions
} from './dashboardMetrics.js';
import { apiUrl } from './services/api.js';

const API_URL = apiUrl('/api/eval/dashboard/shipments');

const statusColors = {
  'NDR Open': '#f59e0b',
  'Address Updated': '#3b82f6',
  'Reattempt Scheduled': '#16a34a',
  'RTO Confirmed': '#dc5555',
  'Human Takeover': '#8b5cf6',
  'Prepaid Conversion': '#16a34a'
};

const statusMap = {
  ndr_open: 'NDR Open',
  address_updated: 'Address Updated',
  reattempt_scheduled: 'Reattempt Scheduled',
  rto_confirmed: 'RTO Confirmed',
  human_takeover: 'Human Takeover',
  prepaid_converted: 'Prepaid Conversion'
};

function formatShipment(s) {
  const address = s.address ?? {};
  const timeline = Array.isArray(s.timeline)
    ? s.timeline.map((event) => {
        if (typeof event === 'string') {
          return { event, description: event, timestamp: '' };
        }

        const name = event.event || event.type || event.description || 'Shipment updated';
        return {
          ...event,
          event: name,
          description: event.description || name,
          timestamp: event.timestamp || ''
        };
      }).sort((left, right) => {
        const leftTime = Date.parse(left.timestamp) || 0;
        const rightTime = Date.parse(right.timestamp) || 0;
        return leftTime - rightTime;
      })
    : [];

  return {
    awb: s.awb || 'Unknown AWB',
    customer: s.customer_name || 'Unknown customer',
    phone: s.phone || 'Not available',
    city: s.address?.city || '',
    address,
    language: s.language || 'English',
    reason: s.reason || s.reason_code || 'Delivery failed',
    code: s.reason_code || '',
    payment: s.payment_mode || 'COD',
    nextAttempt: s.next_attempt ?? s.reattempt ?? null,
    status: statusMap[s.status] || s.status || 'NDR Open',
    assignedToHuman: Boolean(s.assigned_to_human),
    conversationCount: Number(s.conversation_count) || 0,
    messages: Array.isArray(s.messages) ? s.messages : [],
    timeline
  };
}

function displayAddress(address) {
  if (typeof address === 'string') return address || 'Not available';
  if (!address || typeof address !== 'object') return 'Not available';

  const parts = ['line1', 'landmark', 'city', 'pincode']
    .map((field) => address[field])
    .filter((value) => value !== null && value !== undefined && String(value).trim())
    .map((value) => String(value).trim());
  return parts.join(', ') || 'Not available';
}

function displayNextAttempt(nextAttempt) {
  if (nextAttempt === null || nextAttempt === undefined || nextAttempt === '') {
    return 'Not scheduled';
  }
  if (typeof nextAttempt !== 'object') return String(nextAttempt);

  const parts = [nextAttempt.date, nextAttempt.slot]
    .filter((value) => value !== null && value !== undefined && String(value).trim())
    .map((value) => String(value).trim());
  return parts.join(' · ') || JSON.stringify(nextAttempt);
}

function formatDuration(milliseconds) {
  const minutes = Math.round(milliseconds / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

export default function App() {
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [conversationsByAwb, setConversationsByAwb] = useState({});
  const [conversationDrafts, setConversationDrafts] = useState({});
  const [conversationErrors, setConversationErrors] = useState({});
  const [startingAwbs, setStartingAwbs] = useState(() => new Set());
  const [sendingAwbs, setSendingAwbs] = useState(() => new Set());
  const [takeoverAwbs, setTakeoverAwbs] = useState(() => new Set());
  const [takeoverErrors, setTakeoverErrors] = useState({});
  const startingRequests = useRef(new Set());
  const sendingRequests = useRef(new Set());
  const takeoverRequests = useRef(new Set());

  const fetchShipments = async () => {
    try {
      setLoading(true);
      setError('');

      const response = await fetch(API_URL);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const serverError = [data.error, data.details]
          .filter((message) => typeof message === 'string' && message.trim())
          .join(': ');
        throw new Error(serverError || `Server returned ${response.status}`);
      }

      const rows = Array.isArray(data)
        ? data
        : data.ndrs || data.data || [];

      if (!Array.isArray(rows)) {
        throw new Error('Invalid shipment data received from server');
      }

      const formattedShipments = rows.map(formatShipment);

      setShipments(formattedShipments);

      setSelectedId((currentId) => {
        if (
          currentId &&
          formattedShipments.some((s) => s.awb === currentId)
        ) {
          return currentId;
        }

        return formattedShipments[0]?.awb || '';
      });

    } catch (err) {
      console.error('Shipment fetch error:', err);
      setError(err.message || 'Unable to load shipments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShipments();
  }, []);

  const selected = shipments.find(
    (s) => s.awb === selectedId
  );
  const activeConversation = selected
    ? conversationsByAwb[selected.awb]
    : null;
  const displayMessages = activeConversation?.messages || (selected
    ? selected.messages.map((message) => ({
        ...message,
        from: message.from || (message.sender === 'customer' ? 'customer' : 'agent')
      }))
    : []);

  const filtered = useMemo(() => {
    return shipments.filter((s) => {
      const matchesFilter =
        filter === 'All' ||
        (filter === 'Open' && !s.assignedToHuman && !isResolvedShipment(s)) ||
        (filter === 'Resolved' && !s.assignedToHuman && isResolvedShipment(s)) ||
        (filter === 'Human Takeover' && s.assignedToHuman);

      const q = search.toLowerCase();

      const matchesSearch =
        s.awb.toLowerCase().includes(q) ||
        s.customer.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q);

      return matchesFilter && matchesSearch;
    });
  }, [shipments, filter, search]);

  const metrics = calculateDashboardMetrics(shipments);
  const averageResolutionTime = metrics.averageResolutionTimeMs === null
    ? '—'
    : formatDuration(metrics.averageResolutionTimeMs);

  const handleRefresh = async () => {
    setRefreshing(true);

    try {
      await fetchShipments();
    } finally {
      setRefreshing(false);
    }
  };

  const handleTakeover = async () => {
    if (!selected) return;

    const awb = selected.awb;
    if (takeoverRequests.current.has(awb)) return;

    takeoverRequests.current.add(awb);
    setTakeoverAwbs((previous) => new Set(previous).add(awb));
    setTakeoverErrors((previous) => ({ ...previous, [awb]: '' }));

    try {
      const response = await fetch(
        apiUrl(`/api/eval/dashboard/shipments/${encodeURIComponent(awb)}/takeover`),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ active: !selected.assignedToHuman })
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || data.message || `Server returned ${response.status}`);
      }

      void fetchShipments();
    } catch (err) {
      console.error('Human takeover error:', err);
      setTakeoverErrors((previous) => ({
        ...previous,
        [awb]: err.message || 'Unable to update human assignment'
      }));
    } finally {
      takeoverRequests.current.delete(awb);
      setTakeoverAwbs((previous) => {
        const next = new Set(previous);
        next.delete(awb);
        return next;
      });
    }
  };

  const handleStartConversation = async () => {
    if (!selected) return;

    const awb = selected.awb;
    if (conversationsByAwb[awb] || startingRequests.current.has(awb)) return;

    startingRequests.current.add(awb);
    setStartingAwbs((previous) => new Set(previous).add(awb));
    setConversationErrors((previous) => ({ ...previous, [awb]: '' }));

    try {
      const response = await fetch(apiUrl('/api/eval/conversations'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb, tms_api_key: 'mock-key' })
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || data.message || `Server returned ${response.status}`);
      }
      if (typeof data.conversation_id !== 'string' || !Array.isArray(data.messages)) {
        throw new Error('Invalid conversation response received from server');
      }
      const agentMessages = data.messages
        .filter((message) => typeof message?.text === 'string')
        .map((message) => ({ from: 'agent', text: message.text }));
      if (agentMessages.length === 0) {
        throw new Error('Conversation response did not include an agent greeting');
      }

      setConversationsByAwb((previous) => ({
        ...previous,
        [awb]: {
          id: data.conversation_id,
          messages: agentMessages
        }
      }));
      void fetchShipments();
    } catch (err) {
      console.error('Conversation start error:', err);
      setConversationErrors((previous) => ({
        ...previous,
        [awb]: err.message || 'Unable to start conversation'
      }));
    } finally {
      startingRequests.current.delete(awb);
      setStartingAwbs((previous) => {
        const next = new Set(previous);
        next.delete(awb);
        return next;
      });
    }
  };

  const handleSendMessage = async (event) => {
    event.preventDefault();
    if (!selected) return;

    const awb = selected.awb;
    const conversation = conversationsByAwb[awb];
    const text = (conversationDrafts[awb] || '').trim();
    if (!conversation?.id || !text || sendingRequests.current.has(awb)) return;

    sendingRequests.current.add(awb);
    setSendingAwbs((previous) => new Set(previous).add(awb));
    setConversationErrors((previous) => ({ ...previous, [awb]: '' }));

    try {
      const response = await fetch(
        apiUrl(`/api/eval/conversations/${encodeURIComponent(conversation.id)}/messages`),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text })
        }
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || data.message || `Server returned ${response.status}`);
      }
      if (!Array.isArray(data.messages)) {
        throw new Error('Invalid message response received from server');
      }

      const agentMessages = data.messages
        .filter((message) => typeof message?.text === 'string')
        .map((message) => ({ from: 'agent', text: message.text }));
      if (agentMessages.length === 0) {
        throw new Error('Message response did not include an agent reply');
      }

      setConversationsByAwb((previous) => ({
        ...previous,
        [awb]: {
          ...previous[awb],
          messages: [
            ...previous[awb].messages,
            { from: 'customer', text },
            ...agentMessages
          ]
        }
      }));
      setConversationDrafts((previous) => ({ ...previous, [awb]: '' }));
      void fetchShipments();
    } catch (err) {
      console.error('Conversation message error:', err);
      setConversationErrors((previous) => ({
        ...previous,
        [awb]: err.message || 'Unable to send message'
      }));
    } finally {
      sendingRequests.current.delete(awb);
      setSendingAwbs((previous) => {
        const next = new Set(previous);
        next.delete(awb);
        return next;
      });
    }
  };

  const cardStyle = {
    background: '#fff',
    border: '1px solid #e8eaf0',
    borderRadius: 12,
    padding: 18
  };

  const buttonStyle = {
    border: '1px solid #e2e5eb',
    background: '#fff',
    borderRadius: 8,
    padding: '9px 13px',
    cursor: 'pointer',
    fontSize: 13
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#f5f7fb',
        color: '#172033',
        fontFamily: 'Inter, Arial, sans-serif'
      }}
    >
      <header
        style={{
          background: '#111827',
          color: 'white',
          padding: '17px 3%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              background: '#16a36a',
              padding: 9,
              borderRadius: 10
            }}
          >
            <Truck size={24} />
          </div>

          <div>
            <div style={{ fontSize: 19, fontWeight: 750 }}>
              Dellivery
            </div>
            <div style={{ fontSize: 11, color: '#aab4c5' }}>
              NDR RESCUE OPERATIONS
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span style={{ fontSize: 12, color: '#aab4c5' }}>
            <span style={{ color: '#22c55e' }}>●</span> Demo environment
          </span>
          <span style={{ fontSize: 13 }}>Operations Console</span>
        </div>
      </header>

      <main style={{ maxWidth: 1450, margin: 'auto', padding: '28px 3%' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 22
          }}
        >
          <div>
            <h1 style={{ fontSize: 25, margin: 0 }}>
              Delivery Rescue Dashboard
            </h1>

            <p style={{ color: '#718096', fontSize: 13 }}>
              Monitor failed deliveries and recover shipments through AI conversations.
            </p>
          </div>

          <button
            style={buttonStyle}
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              size={14}
              style={{ verticalAlign: 'middle', marginRight: 6 }}
            />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {error && (
          <div
            style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: 12,
              borderRadius: 8,
              marginBottom: 18,
              fontSize: 13
            }}
          >
            Shipment loading error: {error}
          </div>
        )}

        {loading && shipments.length === 0 && (
          <p style={{ color: '#718096' }}>Loading shipments...</p>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))',
            gap: 15,
            marginBottom: 24
          }}
        >
          {[
            {
              label: 'Total NDR Shipments',
              value: metrics.total,
              icon: Truck,
              color: '#2563eb'
            },
            {
              label: 'Contacted Shipments',
              value: metrics.contacted,
              icon: MessageCircle,
              color: '#d97706',
              description: metricDefinitions.contacted
            },
            {
              label: 'Open Cases',
              value: metrics.open,
              icon: Clock,
              color: '#0891b2',
              description: metricDefinitions.open
            },
            {
              label: 'Resolved Cases',
              value: metrics.resolved,
              icon: CheckCircle,
              color: '#16a36a',
              description: metricDefinitions.resolved
            },
            {
              label: 'Rescued Percentage',
              value: `${Math.round(metrics.rescueRate)}%`,
              icon: ArrowUpRight,
              color: '#7c3aed',
              description: metricDefinitions.rescued
            },
            {
              label: 'Average Time to Resolve',
              value: averageResolutionTime,
              icon: Clock,
              color: '#0891b2',
              description: metricDefinitions.averageResolutionTime
            }
          ].map((item, i) => {
            const Icon = item.icon;

            return (
              <div key={i} style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span
                    title={item.description}
                    style={{ color: '#718096', fontSize: 12 }}
                  >
                    {item.label}
                  </span>
                  <Icon size={19} color={item.color} />
                </div>

                <div style={{ fontSize: 29, fontWeight: 750, marginTop: 12 }}>
                  {item.value}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(280px,0.9fr) minmax(320px,1.1fr)',
            gap: 18
          }}
        >
          <section style={{ ...cardStyle, minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 15
              }}
            >
              <div>
                <h2 style={{ fontSize: 17, margin: 0 }}>NDR Shipments</h2>
                <p style={{ color: '#8993a4', fontSize: 12 }}>
                  Failed delivery cases
                </p>
              </div>

              <span style={{ fontSize: 12, color: '#718096' }}>
                {filtered.length} shipments
              </span>
            </div>

            <div style={{ position: 'relative', marginBottom: 12 }}>
              <Search
                size={16}
                color="#8993a4"
                style={{ position: 'absolute', left: 11, top: 11 }}
              />

              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search AWB, customer or city..."
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 10px 10px 36px',
                  border: '1px solid #e2e5eb',
                  borderRadius: 8,
                  outline: 'none'
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 7, marginBottom: 14 }}>
              {['All', 'Open', 'Resolved', 'Human Takeover'].map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  style={{
                    ...buttonStyle,
                    background: filter === f ? '#172033' : '#fff',
                    color: filter === f ? '#fff' : '#4b5563',
                    borderColor: filter === f ? '#172033' : '#e2e5eb'
                  }}
                >
                  {f}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 9 }}>
              {filtered.map((s) => (
                <button
                  key={s.awb}
                  onClick={() => setSelectedId(s.awb)}
                  style={{
                    textAlign: 'left',
                    padding: 13,
                    borderRadius: 9,
                    cursor: 'pointer',
                    border:
                      selectedId === s.awb
                        ? '2px solid #2563eb'
                        : '1px solid #e8eaf0',
                    background: selectedId === s.awb ? '#f0f6ff' : '#fff'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      alignItems: 'center'
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>{s.awb}</strong>

                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 650,
                        color: statusColors[s.status] || '#64748b'
                      }}
                    >
                      ● {s.status}
                    </span>
                  </div>

                  <div style={{ fontSize: 13, marginTop: 7 }}>
                    {s.customer}
                  </div>

                  <div
                    style={{
                      color: '#8993a4',
                      fontSize: 11,
                      marginTop: 5
                    }}
                  >
                    {s.reason} · {s.city}
                  </div>
                </button>
              ))}

              {filtered.length === 0 && (
                <p style={{ color: '#8993a4', fontSize: 13 }}>
                  No shipments found.
                </p>
              )}
            </div>
          </section>

          <section style={{ display: 'grid', gap: 18, minWidth: 0 }}>
            {selected ? (
              <>
                <div style={cardStyle}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10,
                      flexWrap: 'wrap'
                    }}
                  >
                    <div>
                      <span style={{ color: '#8993a4', fontSize: 11 }}>
                        SHIPMENT DETAILS
                      </span>

                      <h2 style={{ fontSize: 19, margin: '5px 0' }}>
                        {selected.awb}
                      </h2>

                      <span
                        style={{
                          color: statusColors[selected.status] || '#64748b',
                          fontSize: 12,
                          fontWeight: 700
                        }}
                      >
                        ● {selected.status}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleTakeover}
                      disabled={takeoverAwbs.has(selected.awb)}
                      style={{
                        ...buttonStyle,
                        background: selected.assignedToHuman
                          ? '#f3e8ff'
                          : '#172033',
                        color: selected.assignedToHuman
                          ? '#7c3aed'
                          : '#fff'
                      }}
                    >
                      <UserRound
                        size={14}
                        style={{ verticalAlign: 'middle', marginRight: 5 }}
                      />
                      {takeoverAwbs.has(selected.awb)
                        ? 'Updating...'
                        : selected.assignedToHuman
                          ? 'Release to AI agent'
                          : 'Take over'}
                    </button>
                  </div>

                  {takeoverErrors[selected.awb] && (
                    <div
                      role="alert"
                      style={{
                        color: '#991b1b',
                        background: '#fee2e2',
                        padding: 10,
                        borderRadius: 8,
                        marginTop: 12,
                        fontSize: 12
                      }}
                    >
                      {takeoverErrors[selected.awb]}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
                      gap: 16,
                      marginTop: 20
                    }}
                  >
                    {[
                      ['Customer', selected.customer],
                      ['Phone', selected.phone],
                      ['City', selected.city],
                      ['Address', displayAddress(selected.address)],
                      ['Language', selected.language],
                      ['Failure reason', selected.reason],
                      ['Payment mode', selected.payment],
                      ['Next attempt', displayNextAttempt(selected.nextAttempt)]
                    ].map(([label, value]) => (
                      <div key={label}>
                        <div style={{ fontSize: 11, color: '#8993a4' }}>
                          {label}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>
                          {value || 'Not available'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={cardStyle}>
                  <h2 style={{ fontSize: 16, margin: '0 0 16px' }}>
                    <MessageCircle
                      size={17}
                      style={{ verticalAlign: 'middle', marginRight: 7 }}
                    />
                    Customer Conversation
                  </h2>

                  {selected.assignedToHuman && (
                    <p
                      role="status"
                      style={{ color: '#7c3aed', fontSize: 12, marginBottom: 12 }}
                    >
                      Automated responses are paused while a human operator owns this shipment.
                    </p>
                  )}

                  {!selected.assignedToHuman && !conversationsByAwb[selected.awb] && (
                    <button
                      type="button"
                      onClick={handleStartConversation}
                      disabled={startingAwbs.has(selected.awb)}
                      style={{
                        ...buttonStyle,
                        background: '#172033',
                        color: '#fff',
                        marginBottom: 14
                      }}
                    >
                      {startingAwbs.has(selected.awb)
                        ? 'Starting conversation...'
                        : 'Start conversation'}
                    </button>
                  )}

                  {conversationErrors[selected.awb] && (
                    <div
                      role="alert"
                      style={{
                        background: '#fee2e2',
                        color: '#991b1b',
                        padding: 10,
                        borderRadius: 8,
                        marginBottom: 12,
                        fontSize: 12
                      }}
                    >
                      {conversationErrors[selected.awb]}
                    </div>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gap: 10,
                      maxHeight: 220,
                      overflowY: 'auto'
                    }}
                  >
                    {displayMessages.length > 0 ? (
                      displayMessages.map((m, i) => (
                        <div
                          key={i}
                          style={{
                            justifySelf:
                              m.from === 'customer' ? 'end' : 'start',
                            maxWidth: '85%',
                            background:
                              m.from === 'customer' ? '#dcfce7' : '#f0f2f6',
                            padding: '10px 12px',
                            borderRadius: 10,
                            fontSize: 12,
                            lineHeight: 1.5
                          }}
                        >
                          <div
                            style={{
                              fontSize: 10,
                              color: '#718096',
                              marginBottom: 4
                            }}
                          >
                            {m.from === 'customer' ? 'Customer' : 'AI Agent'}
                          </div>
                          {m.text}
                        </div>
                      ))
                    ) : (
                      <p style={{ fontSize: 12, color: '#8993a4' }}>
                        No conversation messages yet.
                      </p>
                    )}
                    {sendingAwbs.has(selected.awb) && (
                      <div
                        role="status"
                        style={{
                          justifySelf: 'start',
                          color: '#718096',
                          fontSize: 12,
                          padding: '4px 2px'
                        }}
                      >
                        <RefreshCw
                          size={13}
                          style={{
                            verticalAlign: 'middle',
                            marginRight: 6,
                            animation: 'spin 1s linear infinite'
                          }}
                        />
                        Agent is responding...
                      </div>
                    )}
                  </div>

                  {conversationsByAwb[selected.awb] && !selected.assignedToHuman && (
                    <form
                      onSubmit={handleSendMessage}
                      style={{
                        display: 'flex',
                        gap: 8,
                        marginTop: 14
                      }}
                    >
                      <input
                        aria-label="Customer message"
                        value={conversationDrafts[selected.awb] || ''}
                        onChange={(event) =>
                          setConversationDrafts((previous) => ({
                            ...previous,
                            [selected.awb]: event.target.value
                          }))
                        }
                        placeholder="Type a customer reply..."
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '10px 12px',
                          border: '1px solid #e2e5eb',
                          borderRadius: 8,
                          outline: 'none'
                        }}
                      />
                      <button
                        type="submit"
                        disabled={
                          sendingAwbs.has(selected.awb) ||
                          !(conversationDrafts[selected.awb] || '').trim()
                        }
                        style={{
                          ...buttonStyle,
                          background: '#172033',
                          color: '#fff'
                        }}
                      >
                        {sendingAwbs.has(selected.awb) ? 'Sending...' : 'Send'}
                      </button>
                    </form>
                  )}

                  <div
                    style={{
                      fontSize: 11,
                      color: '#8993a4',
                      marginTop: 13,
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center'
                    }}
                  >
                    <ShieldCheck size={14} />
                    Conversation preview
                  </div>
                </div>

                <div style={cardStyle}>
                  <h2 style={{ fontSize: 16, margin: '0 0 15px' }}>
                    <Clock
                      size={17}
                      style={{ verticalAlign: 'middle', marginRight: 7 }}
                    />
                    Shipment Timeline
                  </h2>

                  <div style={{ display: 'grid', gap: 13 }}>
                    {selected.timeline.length > 0 ? (
                      selected.timeline.map((event, i) => (
                        <div
                          key={`${event.timestamp}-${event.event}-${i}`}
                          style={{
                            display: 'flex',
                            gap: 10,
                            alignItems: 'flex-start'
                          }}
                        >
                          <CheckCircle size={16} color="#16a36a" />
                          <div>
                            <div style={{ fontSize: 12 }}>{event.description}</div>
                            {event.timestamp && (
                              <time
                                dateTime={event.timestamp}
                                style={{
                                  display: 'block',
                                  color: '#8993a4',
                                  fontSize: 10,
                                  marginTop: 3
                                }}
                              >
                                {new Date(event.timestamp).toLocaleString()}
                              </time>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <p style={{ fontSize: 12, color: '#8993a4' }}>
                        No timeline events available yet.
                      </p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div style={cardStyle}>
                <p style={{ color: '#718096' }}>
                  {loading
                    ? 'Loading shipment details...'
                    : 'Select a shipment to view its details.'}
                </p>
              </div>
            )}
          </section>
        </div>

        <footer
          style={{
            textAlign: 'center',
            color: '#9aa3b2',
            fontSize: 11,
            padding: '25px 0'
          }}
        >
          Dellivery NDR Rescue · Operations Console · Prototype
        </footer>
      </main>

      <style>{`
        @media(max-width:760px) {
          main > div:nth-of-type(2) {
            grid-template-columns: 1fr !important;
          }
        }
        button:hover { opacity: 0.88; }
        button:disabled { opacity: 0.6; cursor: not-allowed; }
        input:focus { border-color: #2563eb !important; }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
