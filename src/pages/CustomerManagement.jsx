import { useState, useEffect, useRef } from 'react';
import { getPhoneError, sanitizePhoneInput } from '../utils/validation';
import { recordActivity, getActivities } from '../utils/recentActivity';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function CustomerManagement() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [showFormModal, setShowFormModal] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    fetchCustomers();
  }, []);

  // Refetch when voice flows / one-shot creates touch a customer
  useEffect(() => {
    function onActivity() {
      const latest = getActivities()[0];
      if (latest && latest.entity === 'customer') {
        fetchCustomers();
      }
    }
    window.addEventListener('voiceActivityChanged', onActivity);
    return () => window.removeEventListener('voiceActivityChanged', onActivity);
  }, []);

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    }
    function handleVoiceCommand(e) {
      if (e.detail?.action === 'OPEN_ADD_CUSTOMER') {
        openAddModal();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('voiceCommand', handleVoiceCommand);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('voiceCommand', handleVoiceCommand);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/customers`);
      if (res.ok) setCustomers(await res.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({ name: '', phone: '', email: '' });
    setEditingId(null);
    setError('');
  };

  const openAddModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = (c) => {
    setEditingId(c.id);
    setForm({
      name: c.name || '',
      phone: c.phone || '',
      email: c.email || ''
    });
    setError('');
    setShowFormModal(true);
    setOpenMenuId(null);
  };

  const closeModal = () => {
    setShowFormModal(false);
    resetForm();
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('Customer name is required');
      return;
    }
    const phoneErr = getPhoneError(form.phone);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const url = editingId
        ? `${API_BASE}/customers/${editingId}`
        : `${API_BASE}/customers`;
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      if (!res.ok) throw new Error('Failed to save customer');
      const saved = await res.json().catch(() => null);
      closeModal();
      if (saved) {
        recordActivity({
          kind: editingId ? 'updated' : 'created',
          entity: 'customer',
          id: saved.id,
          name: saved.name,
          extra: { phone: saved.phone || '' }
        });
      }
      fetchCustomers();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setOpenMenuId(null);
    if (!confirm('Delete this customer? This action cannot be undone.')) return;
    try {
      await fetch(`${API_BASE}/customers/${id}`, { method: 'DELETE' });
      fetchCustomers();
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const filtered = customers.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q)
    );
  });

  const withEmail = customers.filter((c) => c.email).length;
  const withPhone = customers.filter((c) => c.phone).length;

  return (
    <div className="pageContainer">
      <div className="pageHeader pmHeader">
        <div>
          <h1>Customers</h1>
          <p>Manage customer records. These appear in the New Bill dropdown.</p>
        </div>
        <button className="primaryBtn" onClick={openAddModal}>
          <span>+</span> Add Customer
        </button>
      </div>

      <div className="pmStatsRow">
        <div className="pmStatCard">
          <span className="pmStatLabel">Total Customers</span>
          <span className="pmStatValue">{customers.length}</span>
        </div>
        <div className="pmStatCard">
          <span className="pmStatLabel">With Phone</span>
          <span className="pmStatValue">{withPhone}</span>
        </div>
        <div className="pmStatCard">
          <span className="pmStatLabel">With Email</span>
          <span className="pmStatValue">{withEmail}</span>
        </div>
      </div>

      <div className="pmToolbar">
        <div className="pmSearchWrap">
          <span className="pmSearchIcon">🔍</span>
          <input
            type="search"
            placeholder="Search by name, phone or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pmSearchInput"
          />
        </div>
      </div>

      <section className="card pmTableCard">
        {loading ? (
          <div className="pmEmpty">Loading customers...</div>
        ) : filtered.length === 0 ? (
          <div className="pmEmpty">
            {customers.length === 0
              ? 'No customers yet. Click "Add Customer" to create one.'
              : 'No customers match your search.'}
          </div>
        ) : (
          <div className="pmTableWrap">
            <table className="pmTable">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Phone</th>
                  <th>Email</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="pmProductCell">
                          <div className="pmCustomerAvatar">{getInitials(c.name)}</div>
                          <div>
                            <div className="pmProductName">{c.name}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {c.phone ? (
                          <a href={`tel:${c.phone}`} className="pmContactLink">{c.phone}</a>
                        ) : (
                          <span style={{ color: '#9aa8bc' }}>—</span>
                        )}
                      </td>
                      <td>
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className="pmContactLink">{c.email}</a>
                        ) : (
                          <span style={{ color: '#9aa8bc' }}>—</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', position: 'relative' }}>
                        <div
                          className="pmKebabWrap"
                          ref={openMenuId === c.id ? menuRef : null}
                        >
                          <button
                            className="pmKebabBtn"
                            onClick={() => setOpenMenuId(openMenuId === c.id ? null : c.id)}
                            title="Actions"
                          >
                            ⋮
                          </button>
                          {openMenuId === c.id && (
                            <div className="pmKebabMenu">
                              <button onClick={() => openEditModal(c)}>
                                <span>✎</span> Edit
                              </button>
                              <button className="pmDanger" onClick={() => handleDelete(c.id)}>
                                <span>🗑</span> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showFormModal && (
        <div className="modalOverlay" onClick={closeModal}>
          <div className="modalContent pmFormModal" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h2>{editingId ? 'Edit Customer' : 'Add New Customer'}</h2>
              <button className="modalClose" onClick={closeModal}>✕</button>
            </div>

            {error && <div className="authError" style={{ marginBottom: '1rem' }}>{error}</div>}

            <div className="pmFormGrid">
              <label className="pmField pmFieldFull">
                <span>Customer Name <em>*</em></span>
                <input
                  type="text"
                  placeholder="Full name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>

              <label className="pmField">
                <span>Phone Number</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit number"
                  maxLength={10}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}
                />
                <span className="fieldHint" style={{ fontSize: '0.7rem', color: form.phone && form.phone.length !== 10 ? '#d32f2f' : '#8a9bb8' }}>
                  {form.phone && form.phone.length !== 10
                    ? `Need 10 digits (currently ${form.phone.length})`
                    : 'Optional — must be 10 digits if provided'}
                </span>
              </label>

              <label className="pmField">
                <span>Email Address</span>
                <input
                  type="email"
                  placeholder="customer@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>
            </div>

            <div className="pmFormActions">
              <button className="ghostBtn" onClick={closeModal}>Cancel</button>
              <button className="primaryBtn" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Update Customer' : 'Add Customer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
