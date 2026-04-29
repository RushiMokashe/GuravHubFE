import { useState, useEffect, useRef } from 'react';
import { invalidateCategories } from '../utils/catalogCache';
import { recordActivity, getActivities } from '../utils/recentActivity';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function CategoryManagement() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [showFormModal, setShowFormModal] = useState(false);
  const [form, setForm] = useState({ name: '', tagline: '', unit: 'kg', icon: '' });
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    fetchCategories();
  }, []);

  // Refetch when voice flows record a category change
  useEffect(() => {
    function onActivity() {
      const latest = getActivities()[0];
      if (latest && latest.entity === 'category') {
        fetchCategories();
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
      if (e.detail?.action === 'OPEN_ADD_CATEGORY') {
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

  const fetchCategories = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/categories`);
      if (res.ok) setCategories(await res.json());
    } catch (err) {
      console.error('Failed to load categories:', err);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({ name: '', tagline: '', unit: 'kg', icon: '' });
    setEditingId(null);
    setError('');
  };

  const openAddModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = (cat) => {
    setEditingId(cat.id);
    setForm({
      name: cat.name || '',
      tagline: cat.tagline || '',
      unit: cat.unit || 'kg',
      icon: cat.icon || ''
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
      setError('Category name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const url = editingId
        ? `${API_BASE}/categories/${editingId}`
        : `${API_BASE}/categories`;
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save category');
      closeModal();
      invalidateCategories();
      recordActivity({
        kind: editingId ? 'updated' : 'created',
        entity: 'category',
        id: data.id,
        name: data.name,
        extra: { unit: data.unit }
      });
      fetchCategories();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setOpenMenuId(null);
    if (!confirm('Delete this category? Products in this category will NOT be deleted.')) return;
    try {
      await fetch(`${API_BASE}/categories/${id}`, { method: 'DELETE' });
      fetchCategories();
    } catch (err) {
      alert('Error deleting category: ' + err.message);
    }
  };

  const filtered = categories.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.tagline || '').toLowerCase().includes(q) ||
      (c.key || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="pageContainer">
      <div className="pageHeader pmHeader">
        <div>
          <h1>Product Categories</h1>
          <p>Manage categories used across products, catalog, and bills.</p>
        </div>
        <button className="primaryBtn" onClick={openAddModal}>
          <span>+</span> Add Category
        </button>
      </div>

      <div className="pmStatsRow">
        <div className="pmStatCard">
          <span className="pmStatLabel">Total Categories</span>
          <span className="pmStatValue">{categories.length}</span>
        </div>
        <div className="pmStatCard">
          <span className="pmStatLabel">Filtered</span>
          <span className="pmStatValue">{filtered.length}</span>
        </div>
        <div className="pmStatCard">
          <span className="pmStatLabel">Default Unit</span>
          <span className="pmStatValue" style={{ fontSize: '1rem' }}>kg / units</span>
        </div>
      </div>

      <div className="pmToolbar">
        <div className="pmSearchWrap">
          <span className="pmSearchIcon">🔍</span>
          <input
            type="search"
            placeholder="Search by name, tagline or key..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pmSearchInput"
          />
        </div>
      </div>

      <section className="card pmTableCard">
        {loading ? (
          <div className="pmEmpty">Loading categories...</div>
        ) : filtered.length === 0 ? (
          <div className="pmEmpty">
            {categories.length === 0
              ? 'No categories yet. Click "Add Category" to create one.'
              : 'No categories match your search.'}
          </div>
        ) : (
          <div className="pmTableWrap">
            <table className="pmTable">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Tagline</th>
                  <th>Key</th>
                  <th>Unit</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((cat) => {
                  return (
                    <tr key={cat.id}>
                      <td>
                        <div className="pmProductCell">
                          <div className="pmProductIcon">{cat.icon || '📦'}</div>
                          <div>
                            <div className="pmProductName">{cat.name}</div>
                          </div>
                        </div>
                      </td>
                      <td>{cat.tagline || '—'}</td>
                      <td>
                        <span className="pmCategoryBadge">{cat.key || '—'}</span>
                      </td>
                      <td className="pmUnit">{cat.unit || 'units'}</td>
                      <td style={{ textAlign: 'right', position: 'relative' }}>
                        <div
                          className="pmKebabWrap"
                          ref={openMenuId === cat.id ? menuRef : null}
                        >
                          <button
                            className="pmKebabBtn"
                            onClick={() => setOpenMenuId(openMenuId === cat.id ? null : cat.id)}
                            title="Actions"
                          >
                            ⋮
                          </button>
                          {openMenuId === cat.id && (
                            <div className="pmKebabMenu">
                              <button onClick={() => openEditModal(cat)}>
                                <span>✎</span> Edit
                              </button>
                              <button className="pmDanger" onClick={() => handleDelete(cat.id)}>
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
              <h2>{editingId ? 'Edit Category' : 'Add New Category'}</h2>
              <button className="modalClose" onClick={closeModal}>✕</button>
            </div>

            {error && <div className="authError" style={{ marginBottom: '1rem' }}>{error}</div>}

            <div className="pmFormGrid">
              <label className="pmField">
                <span>Category Name <em>*</em></span>
                <input
                  type="text"
                  placeholder="e.g. Electronics"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>

              <label className="pmField">
                <span>Icon (Emoji)</span>
                <input
                  type="text"
                  placeholder="📦"
                  value={form.icon}
                  onChange={(e) => setForm({ ...form, icon: e.target.value })}
                  maxLength={4}
                />
              </label>

              <label className="pmField pmFieldFull">
                <span>Tagline</span>
                <input
                  type="text"
                  placeholder="e.g. Latest Gadgets"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                />
              </label>

              <label className="pmField pmFieldFull">
                <span>Default Unit</span>
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                  <option value="kg">Kg</option>
                  <option value="units">Units</option>
                  <option value="litre">Litre</option>
                  <option value="gram">Gram</option>
                  <option value="pack">Pack</option>
                  <option value="val">pis</option>
                </select>
              </label>
            </div>

            <div className="pmFormActions">
              <button className="ghostBtn" onClick={closeModal}>Cancel</button>
              <button className="primaryBtn" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Update Category' : 'Add Category'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
