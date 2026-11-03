import React from 'react';

export default function QuickReplies({ state, onSelectReply }) {
  const getChips = () => {
    switch (state) {
      case 'GREETING':
        return [
          { label: '🛍️ View Catalog', value: '1', highlight: true },
          { label: '🔍 Check Status', value: '2' },
          { label: '💬 Support', value: '3' }
        ];

      case 'AWAITING_PRODUCT':
        return [
          { label: '1. Earbuds ($49.99)', value: '1' },
          { label: '2. Smart Watch ($79.99)', value: '2' },
          { label: '3. Coffee Brewer ($34.50)', value: '3' },
          { label: '4. Keyboard ($89.00)', value: '4' },
          { label: '5. Backpack ($65.00)', value: '5' },
          { label: '6. Bottle ($24.00)', value: '6' },
          { label: '🔙 Main Menu', value: 'MENU' }
        ];

      case 'AWAITING_QUANTITY':
        return [
          { label: 'Qty: 1', value: '1' },
          { label: 'Qty: 2', value: '2' },
          { label: 'Qty: 3', value: '3' },
          { label: 'Qty: 5', value: '5' },
          { label: '❌ Cancel', value: 'CANCEL', danger: true }
        ];

      case 'AWAITING_CONFIRMATION':
        return [
          { label: '✅ Confirm Order', value: 'CONFIRM', highlight: true },
          { label: '❌ Cancel Order', value: 'CANCEL', danger: true }
        ];

      case 'ORDER_PLACED':
        return [
          { label: '🛍️ Browse Again', value: '1', highlight: true },
          { label: '🔄 Main Menu', value: 'MENU' }
        ];

      case 'AWAITING_STATUS_ID':
        return [
          { label: '🔙 Return to Menu', value: 'MENU' }
        ];

      default:
        return [
          { label: '🛍️ Catalog', value: '1' },
          { label: '🔄 Menu', value: 'MENU' },
          { label: '❌ Cancel', value: 'CANCEL', danger: true }
        ];
    }
  };

  const chips = getChips();

  return (
    <div className="quick-replies-bar">
      {chips.map((chip, idx) => (
        <button
          key={idx}
          className={`quick-reply-chip ${chip.highlight ? 'highlight' : ''} ${chip.danger ? 'danger' : ''}`}
          onClick={() => onSelectReply(chip.value)}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
