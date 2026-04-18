import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function Dashboard() {
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [revenue, setRevenue] = useState(null);
  const [loading, setLoading] = useState(true);

  const [showCctv, setShowCctv] = useState(false);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [customerForm, setCustomerForm] = useState({ name: '', phone: '', email: '' });
  const [customerSaving, setCustomerSaving] = useState(false);
  const [customerError, setCustomerError] = useState('');

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      const [statsRes, revRes] = await Promise.all([
        fetch(`${API_BASE}/dashboard/stats`),
        fetch(`${API_BASE}/dashboard/revenue/weekly`)
      ]);
      if (statsRes.ok) setStats(await statsRes.json());
      if (revRes.ok) setRevenue(await revRes.json());
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddCustomer = async () => {
    setCustomerError('');
    if (!customerForm.name.trim()) {
      setCustomerError('Customer name is required.');
      return;
    }
    setCustomerSaving(true);
    try {
      const res = await fetch(`${API_BASE}/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customerForm)
      });
      if (!res.ok) throw new Error('Failed to save customer');
      setCustomerForm({ name: '', phone: '', email: '' });
      setShowAddCustomer(false);
    } catch (err) {
      setCustomerError(err.message);
    } finally {
      setCustomerSaving(false);
    }
  };

  const KPI = [
    {
      title: "Today's Sales",
      value: stats ? `₹${Number(stats.todaySales || 0).toLocaleString()}` : '₹0',
      rate: '+12.5%',
      helper: 'Live data from invoices',
      theme: 'green',
      icon: '💰'
    },
    {
      title: 'Active Invoices',
      value: stats ? String(stats.activeInvoices || 0) : '0',
      rate: 'Pending',
      helper: stats ? `${stats.overdueInvoices || 0} invoices overdue` : 'No data',
      theme: 'blue',
      icon: '📄'
    },
    {
      title: 'Stock Alerts',
      value: stats ? String(stats.stockAlerts || 0) : '0',
      rate: 'Critical',
      helper: stats && stats.lowStockItems && stats.lowStockItems.length
        ? `Low: ${stats.lowStockItems.slice(0, 2).join(', ')}`
        : 'All items in stock',
      theme: 'red',
      icon: '⚠️'
    }
  ];

  // Build SVG chart points
  const chartWidth = 480;
  const chartHeight = 180;
  const padding = 30;
  const days = revenue?.days || [];
  const maxAmount = Math.max(revenue?.max || 0, 100);
  const stepX = days.length > 1 ? (chartWidth - padding * 2) / (days.length - 1) : 0;
  const points = days.map((d, i) => {
    const x = padding + i * stepX;
    const y = chartHeight - padding - ((d.amount / maxAmount) * (chartHeight - padding * 2));
    return { x, y, ...d };
  });
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1].x} ${chartHeight - padding} L ${points[0].x} ${chartHeight - padding} Z`
    : '';

  return (
    <div className="pageContainer">
      <div className="pageHeader">
        <div>
          <h1>Dashboard Overview</h1>
          <p>Real-time performance across your trade verticals.</p>
        </div>
      </div>

      <div className="cardsRow">
        {KPI.map((item) => (
          <section key={item.title} className={`card metricCard ${item.theme}`}>
            <div className="metricTop">
              <div className="metricIcon">{item.icon}</div>
              <span>{item.rate}</span>
            </div>
            <h3>{item.title}</h3>
            <p className="metricValue">{loading ? '...' : item.value}</p>
            <p className="metricHelper">{item.helper}</p>
          </section>
        ))}
      </div>

      <div className="gridTwo">
        <section className="card revenueCard">
          <div className="cardTitle">
            <strong>Revenue Trends</strong>
            <small>Last 7 days • Total: ₹{revenue ? Number(revenue.total || 0).toLocaleString() : '0'}</small>
          </div>
          {loading ? (
            <div className="chartPlaceholder">Loading chart...</div>
          ) : days.length === 0 || maxAmount === 100 && revenue?.total === 0 ? (
            <div className="chartPlaceholder">No revenue data yet. Create invoices to see trends.</div>
          ) : (
            <div className="chartContainer">
              <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="revenueChart">
                <defs>
                  <linearGradient id="revGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1a5298" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#1a5298" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = padding + t * (chartHeight - padding * 2);
                  return <line key={t} x1={padding} y1={y} x2={chartWidth - padding} y2={y} stroke="#e9eff9" strokeWidth="1" />;
                })}
                {/* Area */}
                <path d={areaPath} fill="url(#revGradient)" />
                {/* Line */}
                <path d={linePath} fill="none" stroke="#1a5298" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                {/* Dots + labels */}
                {points.map((p, i) => (
                  <g key={i}>
                    <circle cx={p.x} cy={p.y} r="4" fill="#fff" stroke="#1a5298" strokeWidth="2">
                      <title>{`${p.label}: ₹${Number(p.amount).toLocaleString()}`}</title>
                    </circle>
                    <text x={p.x} y={chartHeight - 8} textAnchor="middle" className="chartLabel">
                      {p.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </section>

        <section className="card actionCard">
          <div className="cardTitle"><strong>Quick Actions</strong></div>
          <button className="actionBtn" onClick={() => navigate('/track-keeper')}>
            🌶️ Restock Masala
          </button>
          <button className="actionBtn" onClick={() => navigate('/new-bill')}>
            📋 Bulk Invoice
          </button>
          <button className="actionBtn" onClick={() => setShowCctv(true)}>
            📹 CCTV Feed
          </button>
          <button className="actionBtn" onClick={() => setShowAddCustomer(true)}>
            👤 Add Customer
          </button>
        </section>
      </div>

      {/* CCTV Feed Modal */}
      {showCctv && (
        <div className="modalOverlay" onClick={() => setShowCctv(false)}>
          <div className="modalContent" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h2>Live CCTV Feed</h2>
              <button className="modalClose" onClick={() => setShowCctv(false)}>✕</button>
            </div>
            <div className="cctvGrid">
              {['Main Entrance', 'Warehouse A', 'Billing Counter', 'Parking Lot'].map((cam) => (
                <div key={cam} className="cctvCam">
                  <div className="cctvFeed">
                    <span className="liveDot"></span>
                    <span>LIVE</span>
                  </div>
                  <div className="cctvLabel">{cam}</div>
                </div>
              ))}
            </div>
            <p style={{ color: '#6b7fa3', fontSize: '0.85rem', marginTop: '0.5rem' }}>
              Connect your CCTV DVR/NVR system to stream live feeds here.
            </p>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddCustomer && (
        <div className="modalOverlay" onClick={() => setShowAddCustomer(false)}>
          <div className="modalContent" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h2>Add New Customer</h2>
              <button className="modalClose" onClick={() => setShowAddCustomer(false)}>✕</button>
            </div>
            <div className="helpForm">
              {customerError && <div className="authError">{customerError}</div>}
              <label>
                Customer Name *
                <input
                  type="text"
                  placeholder="Full name"
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })}
                />
              </label>
              <label>
                Phone
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  placeholder="customer@example.com"
                  value={customerForm.email}
                  onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })}
                />
              </label>
              <button className="saveBtn" onClick={handleAddCustomer} disabled={customerSaving}>
                {customerSaving ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
