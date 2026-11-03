import React from 'react';
import { RotateCcw, ShoppingBag } from 'lucide-react';

export default function ChatHeader({ onReset, onOpenCatalog, stateName }) {
  return (
    <div className="chat-header">
      <div className="chat-profile">
        <div className="chat-avatar">
          WA
          <span className="online-dot" />
        </div>
        <div className="chat-name-wrap">
          <h3>WA.Shop Assistant</h3>
          <div className="chat-status-text">
            <span>Online • State: {stateName || 'GREETING'}</span>
          </div>
        </div>
      </div>

      <div className="chat-actions">
        <button
          className="btn-icon-light"
          onClick={onOpenCatalog}
          title="Browse Catalog"
        >
          <ShoppingBag size={18} />
        </button>
        <button
          className="btn-icon-light"
          onClick={onReset}
          title="Restart Conversation"
        >
          <RotateCcw size={18} />
        </button>
      </div>
    </div>
  );
}
