import React from 'react';
import { Clock, Cog, Truck, CheckCircle, XCircle } from 'lucide-react';

export default function StatusBadge({ status }) {
  const normalized = (status || 'PENDING').toUpperCase();

  const config = {
    PENDING: {
      label: 'Pending',
      className: 'pending',
      icon: Clock
    },
    PROCESSING: {
      label: 'Processing',
      className: 'processing',
      icon: Cog
    },
    SHIPPED: {
      label: 'Shipped',
      className: 'shipped',
      icon: Truck
    },
    DELIVERED: {
      label: 'Delivered',
      className: 'delivered',
      icon: CheckCircle
    },
    CANCELLED: {
      label: 'Cancelled',
      className: 'cancelled',
      icon: XCircle
    }
  };

  const item = config[normalized] || config.PENDING;
  const IconComponent = item.icon;

  return (
    <span className={`status-badge ${item.className}`}>
      <IconComponent size={12} />
      {item.label}
    </span>
  );
}
