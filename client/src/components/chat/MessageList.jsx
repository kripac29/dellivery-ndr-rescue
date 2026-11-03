import React, { useEffect, useRef } from 'react';
import { CheckCheck } from 'lucide-react';

/**
 * Parses simple WhatsApp markdown: *bold*, _italic_
 */
function formatWhatsAppText(text) {
  if (!text) return '';

  const lines = text.split('\n');

  return lines.map((line, lineIdx) => {
    // Process *bold* and _italic_
    const parts = [];
    let current = line;

    // Split by *bold*
    const boldRegex = /\*([^*]+)\*/g;
    let match;
    let lastIndex = 0;

    const formattedElements = [];

    while ((match = boldRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        formattedElements.push(line.substring(lastIndex, match.index));
      }
      formattedElements.push(<strong key={`b-${match.index}`}>{match[1]}</strong>);
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < line.length) {
      formattedElements.push(line.substring(lastIndex));
    }

    return (
      <React.Fragment key={`line-${lineIdx}`}>
        {formattedElements.length > 0 ? formattedElements : line}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function formatTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function MessageList({ messages, isTyping }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  return (
    <div className="chat-messages-area">
      {messages.map((msg, index) => {
        const isUser = msg.sender === 'user';
        return (
          <div
            key={index}
            className={`message-bubble-row ${isUser ? 'user' : 'bot'}`}
          >
            <div className={`message-bubble ${isUser ? 'user' : 'bot'}`}>
              <div className="message-text">
                {formatWhatsAppText(msg.text)}
              </div>
              <div className="message-meta">
                <span>{formatTime(msg.timestamp)}</span>
                {isUser && <CheckCheck size={14} color="#53bdeb" />}
              </div>
            </div>
          </div>
        );
      })}

      {isTyping && (
        <div className="message-bubble-row bot">
          <div className="typing-indicator">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
