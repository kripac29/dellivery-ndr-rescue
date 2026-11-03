import React, { useState, useEffect } from 'react';
import {
  getWebhookEvents,
  clearWebhookEvents,
  triggerWebhookPayload,
  verifyWebhookToken
} from '../../services/api.js';
import { Terminal, Send, CheckCircle, AlertTriangle, Trash2, RefreshCw, KeyRound } from 'lucide-react';

export default function WebhookInspector() {
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading] = useState(false);
  const [testMode, setTestMode] = useState('meta'); // 'meta' | 'direct' | 'verify'
  const [testResult, setTestResult] = useState(null);
  const [verifyTokenInput, setVerifyTokenInput] = useState('wa_shop_verify_secret_token_123');

  // Sample Meta WhatsApp Cloud API format payload
  const [metaPayloadJson, setMetaPayloadJson] = useState(JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "10987654321",
        changes: [
          {
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "+15550268",
                phone_number_id: "100234567890"
              },
              contacts: [
                {
                  profile: { name: "Sarah Connor" },
                  wa_id: "14155552671"
                }
              ],
              messages: [
                {
                  from: "14155552671",
                  id: `wamid_${Date.now()}`,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  text: { body: "1" },
                  type: "text"
                }
              ]
            },
            field: "messages"
          }
        ]
      }
    ]
  }, null, 2));

  // Direct simple payload for quick testing
  const [directPayloadJson, setDirectPayloadJson] = useState(JSON.stringify({
    sender: "14155552671",
    message: "CONFIRM",
    name: "Sarah Connor"
  }, null, 2));

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const data = await getWebhookEvents(50);
      setEvents(data.events || []);
      if (data.events?.length > 0 && !selectedEvent) {
        setSelectedEvent(data.events[0]);
      }
    } catch (err) {
      console.error('Failed to load webhook events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const handleClear = async () => {
    if (!window.confirm('Clear all recorded webhook events?')) return;
    try {
      await clearWebhookEvents();
      setEvents([]);
      setSelectedEvent(null);
    } catch (err) {
      alert('Failed to clear events: ' + err.message);
    }
  };

  const handleSendTestWebhook = async () => {
    setTestResult(null);
    let payloadToSend;
    try {
      const jsonStr = testMode === 'meta' ? metaPayloadJson : directPayloadJson;
      payloadToSend = JSON.parse(jsonStr);
    } catch (err) {
      alert('Invalid JSON in payload editor: ' + err.message);
      return;
    }

    try {
      const res = await triggerWebhookPayload(payloadToSend);
      setTestResult({
        success: res.ok,
        status: res.status,
        data: res.data
      });
      fetchEvents();
    } catch (err) {
      setTestResult({
        success: false,
        error: err.message
      });
    }
  };

  const handleTestVerification = async () => {
    setTestResult(null);
    try {
      const res = await verifyWebhookToken(verifyTokenInput, 'challenge_wa_shop_ok');
      setTestResult({
        success: res.ok,
        status: res.status,
        text: res.text
      });
      fetchEvents();
    } catch (err) {
      setTestResult({
        success: false,
        error: err.message
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Banner / Explanation */}
      <div className="card" style={{ backgroundColor: '#f8fafc', borderLeft: '4px solid #128C7E' }}>
        <h3 style={{ fontSize: '0.95rem', fontWeight: '700', marginBottom: '0.35rem' }}>
          ⚡ Meta WhatsApp Webhook Simulator & Inspector
        </h3>
        <p style={{ fontSize: '0.82rem', color: '#64748b', lineHeight: 1.5 }}>
          Test the exact <code>POST /webhook</code> message ingestion and <code>GET /webhook</code> verification handshake
          required by Meta WhatsApp Cloud API. All live events dispatched by customers or simulated requests are logged below.
        </p>
      </div>

      <div className="webhook-layout">
        {/* Left Column: Event List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h4 style={{ fontSize: '0.85rem', fontWeight: '700', textTransform: 'uppercase', color: '#64748b' }}>
              Logged Events ({events.length})
            </h4>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button className="btn-secondary" onClick={fetchEvents} style={{ padding: '0.3rem 0.5rem' }}>
                <RefreshCw size={12} className={loading ? 'spin' : ''} />
              </button>
              <button className="btn-secondary" onClick={handleClear} style={{ padding: '0.3rem 0.5rem', color: '#ef4444' }}>
                <Trash2 size={12} />
              </button>
            </div>
          </div>

          <div style={{ maxHeight: '600px', overflowY: 'auto' }}>
            {events.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b' }}>
                <Terminal size={24} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                <p style={{ fontSize: '0.85rem' }}>No webhook events logged yet.</p>
                <p style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>Send a test payload to see logs.</p>
              </div>
            ) : (
              events.map((evt) => {
                const isSelected = selectedEvent?.id === evt.id;
                const isGet = evt.method === 'GET';
                return (
                  <div
                    key={evt.id}
                    className={`webhook-log-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedEvent(evt)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        padding: '0.15rem 0.45rem',
                        borderRadius: '4px',
                        backgroundColor: isGet ? '#e0f2fe' : '#ecfdf5',
                        color: isGet ? '#0369a1' : '#065f46'
                      }}>
                        {evt.method}
                      </span>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        {new Date(evt.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', fontWeight: '600', color: '#0f172a' }}>
                      {evt.details || 'Webhook message event'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Webhook Trigger & Raw Viewer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Webhook Testing Console */}
          <div className="card">
            <div className="card-title">
              <span>Send Test Webhook</span>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button
                  className={`filter-pill ${testMode === 'meta' ? 'active' : ''}`}
                  onClick={() => setTestMode('meta')}
                >
                  Meta Cloud Format
                </button>
                <button
                  className={`filter-pill ${testMode === 'direct' ? 'active' : ''}`}
                  onClick={() => setTestMode('direct')}
                >
                  Direct JSON
                </button>
                <button
                  className={`filter-pill ${testMode === 'verify' ? 'active' : ''}`}
                  onClick={() => setTestMode('verify')}
                >
                  GET Verification
                </button>
              </div>
            </div>

            {testMode === 'verify' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <p style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  Simulates Meta's challenge handshake by hitting <code>GET /webhook?hub.mode=subscribe&hub.verify_token=...</code>
                </p>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: '600' }}>Verification Token:</label>
                  <input
                    type="text"
                    className="chat-input-field"
                    value={verifyTokenInput}
                    onChange={(e) => setVerifyTokenInput(e.target.value)}
                    style={{ width: '100%', marginTop: '0.25rem' }}
                  />
                </div>
                <button
                  className="btn-primary"
                  onClick={handleTestVerification}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', width: 'fit-content' }}
                >
                  <KeyRound size={15} />
                  <span>Verify Challenge Handshake</span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <p style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  Modify the JSON below and click <strong>Dispatch Webhook Event</strong> to send to <code>POST /webhook</code>.
                </p>
                <textarea
                  style={{
                    width: '100%',
                    height: '140px',
                    fontFamily: 'monospace',
                    fontSize: '0.78rem',
                    padding: '0.6rem',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    backgroundColor: '#f8fafc'
                  }}
                  value={testMode === 'meta' ? metaPayloadJson : directPayloadJson}
                  onChange={(e) => {
                    if (testMode === 'meta') setMetaPayloadJson(e.target.value);
                    else setDirectPayloadJson(e.target.value);
                  }}
                />
                <button
                  className="btn-primary"
                  onClick={handleSendTestWebhook}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', width: 'fit-content' }}
                >
                  <Send size={14} />
                  <span>Dispatch Webhook Event</span>
                </button>
              </div>
            )}

            {/* Test Execution Result */}
            {testResult && (
              <div style={{
                marginTop: '0.85rem',
                padding: '0.75rem',
                borderRadius: '8px',
                backgroundColor: testResult.success ? '#ecfdf5' : '#fee2e2',
                border: `1px solid ${testResult.success ? '#a7f3d0' : '#fecaca'}`,
                fontSize: '0.82rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: '700', color: testResult.success ? '#065f46' : '#991b1b' }}>
                  {testResult.success ? <CheckCircle size={15} /> : <AlertTriangle size={15} />}
                  <span>{testResult.success ? `Success (HTTP ${testResult.status})` : 'Request Failed'}</span>
                </div>
                <pre style={{ marginTop: '0.35rem', fontSize: '0.75rem', overflowX: 'auto' }}>
                  {JSON.stringify(testResult.data || testResult.text || testResult.error, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Detailed Event Inspector */}
          <div className="card">
            <div className="card-title">
              <span>Event Details Viewer</span>
              {selectedEvent && (
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  ID: {selectedEvent.id}
                </span>
              )}
            </div>

            {selectedEvent ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  <strong>Received at:</strong> {new Date(selectedEvent.timestamp).toLocaleString()}
                </div>
                <pre className="raw-json-viewer">
                  {JSON.stringify(selectedEvent, null, 2)}
                </pre>
              </div>
            ) : (
              <div style={{ color: '#64748b', fontSize: '0.85rem' }}>
                Select a webhook event from the left list to view its complete payload and headers.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
