import React from 'react';
import { X, Check } from 'lucide-react';

export default function CatalogModal({ isOpen, onClose, products, onSelectProduct }) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '650px' }}>
        <div className="modal-header">
          <h3 style={{ fontSize: '1.1rem', fontWeight: '700' }}>🛍️ Product Catalog</h3>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body" style={{ maxHeight: '450px', overflowY: 'auto' }}>
          {products.map((p) => {
            const inStock = p.stock > 0;
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.85rem',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff'
                }}
              >
                <div style={{ flex: 1, paddingRight: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                    <span style={{
                      backgroundColor: '#f1f5f9',
                      padding: '0.15rem 0.45rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      fontWeight: '700'
                    }}>
                      #{p.number}
                    </span>
                    <h4 style={{ fontSize: '0.95rem', fontWeight: '600', color: '#0f172a' }}>{p.name}</h4>
                    <span style={{
                      fontSize: '0.7rem',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '100px',
                      backgroundColor: inStock ? '#ecfdf5' : '#fee2e2',
                      color: inStock ? '#065f46' : '#991b1b',
                      fontWeight: '600'
                    }}>
                      {inStock ? `${p.stock} in stock` : 'Out of Stock'}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.82rem', color: '#64748b', marginBottom: '0.25rem' }}>
                    {p.description}
                  </p>
                  <div style={{ fontSize: '0.9rem', fontWeight: '700', color: '#0f172a' }}>
                    ${p.price.toFixed(2)}
                  </div>
                </div>

                <div>
                  <button
                    className="btn-primary"
                    disabled={!inStock}
                    onClick={() => {
                      onSelectProduct(String(p.number));
                      onClose();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      opacity: inStock ? 1 : 0.5
                    }}
                  >
                    <Check size={14} />
                    <span>Select</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
