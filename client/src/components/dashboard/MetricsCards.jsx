import React from 'react';
import { ShoppingBag, Clock, CheckCircle, DollarSign } from 'lucide-react';

export default function MetricsCards({ stats }) {
  const cards = [
    {
      title: 'Total Orders',
      value: stats?.totalOrders || 0,
      icon: ShoppingBag,
      colorClass: 'blue'
    },
    {
      title: 'Pending Fulfillment',
      value: stats?.pendingOrders || 0,
      icon: Clock,
      colorClass: 'yellow'
    },
    {
      title: 'Completed / Shipped',
      value: (stats?.shippedOrders || 0) + (stats?.deliveredOrders || 0),
      icon: CheckCircle,
      colorClass: 'green'
    },
    {
      title: 'Total Revenue',
      value: `$${(stats?.totalRevenue || 0).toFixed(2)}`,
      icon: DollarSign,
      colorClass: 'purple'
    }
  ];

  return (
    <div className="metrics-grid">
      {cards.map((c, i) => {
        const IconComponent = c.icon;
        return (
          <div key={i} className="metric-card">
            <div className="metric-info">
              <h4>{c.title}</h4>
              <div className="metric-value">{c.value}</div>
            </div>
            <div className={`metric-icon-wrap ${c.colorClass}`}>
              <IconComponent size={24} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
