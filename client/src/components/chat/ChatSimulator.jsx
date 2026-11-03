import React, { useState, useEffect } from 'react';
import ChatHeader from './ChatHeader.jsx';
import MessageList from './MessageList.jsx';
import QuickReplies from './QuickReplies.jsx';
import MessageInput from './MessageInput.jsx';
import CatalogModal from './CatalogModal.jsx';
import { sendChatMessage, getChatSession, resetChatSession, getProducts } from '../../services/api.js';
import { ShoppingBag, RefreshCw, Info, CheckCircle2 } from 'lucide-react';

export default function ChatSimulator({ onOrderCreated }) {
  const [sessionId, setSessionId] = useState(() => {
    return localStorage.getItem('washop_session_id') || `user_${Math.floor(100000 + Math.random() * 900000)}`;
  });
  const [messages, setMessages] = useState([]);
  const [currentState, setCurrentState] = useState('GREETING');
  const [lastOrderId, setLastOrderId] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [products, setProducts] = useState([]);
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Save session ID
  useEffect(() => {
    localStorage.setItem('washop_session_id', sessionId);
  }, [sessionId]);

  // Load products catalog
  useEffect(() => {
    getProducts()
      .then(setProducts)
      .catch((err) => console.error('Failed to load products:', err));
  }, []);

  // Fetch or initialize session
  useEffect(() => {
    setIsTyping(true);
    getChatSession(sessionId)
      .then((data) => {
        setMessages(data.history || []);
        setCurrentState(data.state || 'GREETING');
        setLastOrderId(data.lastConfirmedOrderId || null);
      })
      .catch((err) => {
        console.error('Session load error:', err);
        setErrorMsg('Could not connect to WA.Shop backend. Ensure server is running.');
      })
      .finally(() => setIsTyping(false));
  }, [sessionId]);

  const handleSendMessage = async (text) => {
    if (!text.trim()) return;

    // Add user message optimistically
    const userMsg = {
      sender: 'user',
      text: text.trim(),
      timestamp: new Date().toISOString()
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsTyping(true);
    setErrorMsg('');

    try {
      const response = await sendChatMessage(sessionId, text.trim());

      setMessages(response.history || []);
      setCurrentState(response.state || 'GREETING');

      if (response.orderId) {
        setLastOrderId(response.orderId);
        if (onOrderCreated) {
          onOrderCreated(response.orderId);
        }
      }
    } catch (err) {
      console.error('Chat error:', err);
      setErrorMsg(err.message || 'Error processing message');
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: `⚠️ *Error:* ${err.message || 'Unable to communicate with assistant. Please try again.'}`,
          timestamp: new Date().toISOString()
        }
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleReset = async () => {
    setIsTyping(true);
    setErrorMsg('');
    try {
      const result = await resetChatSession(sessionId);
      setMessages(result.session.history || []);
      setCurrentState('GREETING');
      setLastOrderId(null);
    } catch (err) {
      console.error('Reset error:', err);
      setErrorMsg('Failed to reset session');
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="simulator-layout">
      {/* Phone Simulator Column */}
      <div>
        {errorMsg && (
          <div style={{
            backgroundColor: '#fee2e2',
            color: '#991b1b',
            padding: '0.6rem 1rem',
            borderRadius: '8px',
            marginBottom: '1rem',
            fontSize: '0.85rem'
          }}>
            {errorMsg}
          </div>
        )}

        <div className="chat-phone-frame">
          <ChatHeader
            stateName={currentState}
            onReset={handleReset}
            onOpenCatalog={() => setIsCatalogOpen(true)}
          />

          <MessageList
            messages={messages}
            isTyping={isTyping}
          />

          <QuickReplies
            state={currentState}
            onSelectReply={handleSendMessage}
          />

          <MessageInput
            onSendMessage={handleSendMessage}
            disabled={isTyping}
          />
        </div>
      </div>

      {/* Side Helper & Inspector Column */}
      <div className="simulator-sidebar">
        {/* State Guide */}
        <div className="card">
          <div className="card-title">
            <span>Conversation Flow</span>
            <span style={{
              fontSize: '0.72rem',
              backgroundColor: '#e0f2fe',
              color: '#0369a1',
              padding: '0.2rem 0.5rem',
              borderRadius: '6px'
            }}>
              {currentState}
            </span>
          </div>

          <div className="step-guide-list">
            <div className={`step-guide-item ${currentState === 'GREETING' ? 'active-step' : ''}`}>
              <div className="step-number">1</div>
              <div>
                <strong>Greeting & Menu</strong>
                <p style={{ color: '#64748b' }}>Reply <code>1</code> or <code>CATALOG</code> to view products.</p>
              </div>
            </div>

            <div className={`step-guide-item ${currentState === 'AWAITING_PRODUCT' ? 'active-step' : ''}`}>
              <div className="step-number">2</div>
              <div>
                <strong>Product Selection</strong>
                <p style={{ color: '#64748b' }}>Select by number (e.g. <code>1</code> for Earbuds).</p>
              </div>
            </div>

            <div className={`step-guide-item ${currentState === 'AWAITING_QUANTITY' ? 'active-step' : ''}`}>
              <div className="step-number">3</div>
              <div>
                <strong>Quantity & Details</strong>
                <p style={{ color: '#64748b' }}>Enter quantity, customer name, phone, and delivery address.</p>
              </div>
            </div>

            <div className={`step-guide-item ${currentState === 'AWAITING_CONFIRMATION' ? 'active-step' : ''}`}>
              <div className="step-number">4</div>
              <div>
                <strong>Order Confirmation</strong>
                <p style={{ color: '#64748b' }}>Review summary. Explicitly reply <code>CONFIRM</code> to place or <code>CANCEL</code> to discard.</p>
              </div>
            </div>

            <div className={`step-guide-item ${currentState === 'ORDER_PLACED' ? 'active-step' : ''}`}>
              <div className="step-number">5</div>
              <div>
                <strong>Track Order</strong>
                <p style={{ color: '#64748b' }}>Use <code>STATUS &lt;orderId&gt;</code> anytime to check status.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Session Actions */}
        <div className="card">
          <div className="card-title">
            <span>Session Controls</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              <strong>Simulated User Phone:</strong>
              <div style={{ fontFamily: 'monospace', color: '#0f172a', marginTop: '0.15rem' }}>
                +{sessionId.replace(/\D/g, '') || '16315551234'}
              </div>
            </div>

            {lastOrderId && (
              <div style={{
                backgroundColor: '#ecfdf5',
                border: '1px solid #a7f3d0',
                padding: '0.6rem',
                borderRadius: '8px',
                fontSize: '0.82rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#065f46', fontWeight: '600' }}>
                  <CheckCircle2 size={14} />
                  <span>Latest Confirmed Order:</span>
                </div>
                <div style={{ fontFamily: 'monospace', fontWeight: '700', fontSize: '0.95rem', color: '#047857', marginTop: '0.2rem' }}>
                  {lastOrderId}
                </div>
                <button
                  className="quick-reply-chip"
                  style={{ marginTop: '0.5rem', width: '100%', textAlign: 'center' }}
                  onClick={() => handleSendMessage(`STATUS ${lastOrderId}`)}
                >
                  Track {lastOrderId}
                </button>
              </div>
            )}

            <button
              className="btn-secondary"
              onClick={handleReset}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginTop: '0.25rem' }}
            >
              <RefreshCw size={14} />
              <span>Reset Chat Simulator</span>
            </button>
          </div>
        </div>
      </div>

      <CatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        products={products}
        onSelectProduct={handleSendMessage}
      />
    </div>
  );
}
