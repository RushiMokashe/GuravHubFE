import { useState, useEffect, useRef } from 'react';
import { fileToCompressedDataUrl } from '../utils/image';
import { invalidateProducts } from '../utils/catalogCache';
import { recordActivity, getActivities } from '../utils/recentActivity';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

const EMPTY_FORM = { name: '', price: '', category: '', unit: '', description: '', image: '' };

export default function ProductManagement() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');

  const [showFormModal, setShowFormModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [imageError, setImageError] = useState('');
  const fileInputRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    fetchAll();
  }, []);

  // Refetch whenever a voice flow records a product or category change
  useEffect(() => {
    function onActivity() {
      const latest = getActivities()[0];
      if (latest && (latest.entity === 'product' || latest.entity === 'category')) {
        fetchAll();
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
      if (e.detail?.action === 'OPEN_ADD_PRODUCT') {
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

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        fetch(`${API_BASE}/products`),
        fetch(`${API_BASE}/categories`)
      ]);
      if (pRes.ok) setProducts(await pRes.json());
      if (cRes.ok) setCategories(await cRes.json());
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setError('');
    setImageError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const openAddModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name || '',
      price: p.price || '',
      category: p.category || '',
      unit: p.unit || '',
      description: p.description || '',
      image: p.image || ''
    });
    setError('');
    setImageError('');
    setShowFormModal(true);
    setOpenMenuId(null);
  };

  const handleImageChange = async (e) => {
    setImageError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImageError('Image must be smaller than 5 MB.');
      return;
    }
    try {
      const dataUrl = await fileToCompressedDataUrl(file, { maxWidth: 600, maxHeight: 600, quality: 0.85 });
      setForm((prev) => ({ ...prev, image: dataUrl }));
    } catch (err) {
      setImageError(err.message || 'Could not read image');
    }
  };

  const handleRemoveImage = () => {
    setForm((prev) => ({ ...prev, image: '' }));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const closeModal = () => {
    setShowFormModal(false);
    resetForm();
  };

  const handleCategoryChange = (key) => {
    const found = categories.find((c) => c.key === key);
    setForm({ ...form, category: key, unit: found?.unit || form.unit });
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.price || !form.category) {
      setError('Product name, price, and category are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const url = editingId
        ? `${API_BASE}/products/${editingId}`
        : `${API_BASE}/products`;
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          price: Number(form.price),
          category: form.category,
          unit: form.unit,
          description: form.description,
          image: form.image
        })
      });
      if (!res.ok) throw new Error('Failed to save product');
      const saved = await res.json().catch(() => null);
      closeModal();
      invalidateProducts();
      if (saved) {
        recordActivity({
          kind: editingId ? 'updated' : 'created',
          entity: 'product',
          id: saved.id,
          name: saved.name,
          extra: { price: saved.price, category: saved.category }
        });
      }
      fetchAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setOpenMenuId(null);
    if (!confirm('Delete this product? This action cannot be undone.')) return;
    try {
      await fetch(`${API_BASE}/products/${id}`, { method: 'DELETE' });
      invalidateProducts();
      fetchAll();
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  // Filter products by search term and category
  const filteredProducts = products.filter((p) => {
    const matchesSearch = !search ||
      p.name?.toLowerCase().includes(search.toLowerCase()) ||
      p.description?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = !filterCategory || p.category === filterCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="pageContainer">
      <div className="pageHeader pmHeader">
        <div>
          <h1>Manage Products</h1>
          <p>Add, edit, or remove products in your catalog.</p>
        </div>
        <button className="primaryBtn" onClick={openAddModal}>
          <span>+</span> Add Product
        </button>
      </div>

      {/* Stats summary */}
      <div className="pmStatsRow">
        <div className="pmStatCard">
          <span className="pmStatLabel">Total Products</span>
          <span className="pmStatValue">{products.length}</span>
        </div>
        <div className="pmStatCard">
          <span className="pmStatLabel">Categories</span>
          <span className="pmStatValue">{categories.length}</span>
        </div>
        <div className="pmStatCard">
          <span className="pmStatLabel">Filtered</span>
          <span className="pmStatValue">{filteredProducts.length}</span>
        </div>
      </div>

      {/* Search + Filter Toolbar */}
      <div className="pmToolbar">
        <div className="pmSearchWrap">
          <span className="pmSearchIcon">🔍</span>
          <input
            type="search"
            placeholder="Search products by name or description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pmSearchInput"
          />
        </div>
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="pmFilterSelect"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.key}>
              {c.icon || '📦'} {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Products Table */}
      <section className="card pmTableCard">
        {loading ? (
          <div className="pmEmpty">Loading products...</div>
        ) : filteredProducts.length === 0 ? (
          <div className="pmEmpty">
            {products.length === 0
              ? 'No products yet. Click "Add Product" to create your first one.'
              : 'No products match your filters.'}
          </div>
        ) : (
          <div className="pmTableWrap">
            <table className="pmTable">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Unit</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const cat = categories.find((c) => c.key === p.category);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="pmProductCell">
                          {p.image ? (
                            <img src={p.image} alt={p.name} className="pmProductThumb" />
                          ) : (
                            <div className="pmProductIcon">{cat?.icon || '📦'}</div>
                          )}
                          <div>
                            <div className="pmProductName">{p.name}</div>
                            {p.description && (
                              <div className="pmProductDesc">{p.description}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="pmCategoryBadge">
                          {cat ? cat.name : p.category}
                        </span>
                      </td>
                      <td className="pmPrice">₹{Number(p.price).toFixed(2)}</td>
                      <td className="pmUnit">{p.unit || '—'}</td>
                      <td style={{ textAlign: 'right', position: 'relative' }}>
                        <div
                          className="pmKebabWrap"
                          ref={openMenuId === p.id ? menuRef : null}
                        >
                          <button
                            className="pmKebabBtn"
                            onClick={() => setOpenMenuId(openMenuId === p.id ? null : p.id)}
                            title="Actions"
                          >
                            ⋮
                          </button>
                          {openMenuId === p.id && (
                            <div className="pmKebabMenu">
                              <button onClick={() => openEditModal(p)}>
                                <span>✎</span> Edit
                              </button>
                              <button className="pmDanger" onClick={() => handleDelete(p.id)}>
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

      {/* Add/Edit Product Modal */}
      {showFormModal && (
        <div className="modalOverlay" onClick={closeModal}>
          <div className="modalContent pmFormModal" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h2>{editingId ? 'Edit Product' : 'Add New Product'}</h2>
              <button className="modalClose" onClick={closeModal}>✕</button>
            </div>

            {error && <div className="authError" style={{ marginBottom: '1rem' }}>{error}</div>}

            {categories.length === 0 && (
              <div className="authError" style={{ marginBottom: '1rem' }}>
                No categories exist. Please add one in Category Management first.
              </div>
            )}

            <div className="pmFormGrid">
              <label className="pmField">
                <span>Product Name <em>*</em></span>
                <input
                  type="text"
                  placeholder="e.g. Kashmiri Turmeric"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>

              <label className="pmField">
                <span>Price (₹) <em>*</em></span>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </label>

              <label className="pmField">
                <span>Category <em>*</em></span>
                <select value={form.category} onChange={(e) => handleCategoryChange(e.target.value)}>
                  <option value="">Select category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.key}>
                      {c.icon || '📦'} {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pmField">
                <span>Unit</span>
                <input
                  type="text"
                  placeholder="kg, units, pieces..."
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                />
              </label>

              <label className="pmField pmFieldFull">
                <span>Description</span>
                <textarea
                  placeholder="Brief product description (optional)"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </label>

              <div className="pmField pmFieldFull">
                <span style={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#3a5070',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  marginBottom: '0.35rem',
                  display: 'block'
                }}>Product Image</span>

                <div className="pmImageUpload">
                  {form.image ? (
                    <div className="pmImagePreviewWrap">
                      <img src={form.image} alt="Preview" className="pmImagePreview" />
                      <div className="pmImagePreviewActions">
                        <button type="button" className="ghostBtn" onClick={() => fileInputRef.current?.click()}>
                          Change
                        </button>
                        <button type="button" className="iconActionBtn iconDanger" onClick={handleRemoveImage} title="Remove image">
                          🗑
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="pmImageDropzone"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <span className="pmImageDropIcon">📷</span>
                      <strong>Click to upload product image</strong>
                      <small>PNG or JPG, max 5 MB</small>
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    style={{ display: 'none' }}
                  />
                </div>

                {imageError && <div className="authError" style={{ marginTop: '0.5rem' }}>{imageError}</div>}
              </div>
            </div>

            <div className="pmFormActions">
              <button className="ghostBtn" onClick={closeModal}>Cancel</button>
              <button
                className="primaryBtn"
                onClick={handleSave}
                disabled={saving || categories.length === 0}
              >
                {saving ? 'Saving...' : editingId ? 'Update Product' : 'Add Product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
