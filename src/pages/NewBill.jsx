import { useState, useEffect } from 'react';
import { getCart, setCart, clearCart } from '../utils/cart';
import { getPhoneError, sanitizePhoneInput } from '../utils/validation';
import { getProducts } from '../utils/catalogCache';
import { getActivities } from '../utils/recentActivity';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function NewBill() {
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [isNewCustomer, setIsNewCustomer] = useState(false);
  // Load any items added from Product Catalog (cart) — one-time initial load
  const [items, setItems] = useState(() => getCart());
  const [saving, setSaving] = useState(false);

  // Helper so it can be called both on mount and on activity events
  const fetchCustomersFresh = () => {
    fetch(`${API_BASE}/customers`)
      .then((res) => res.json())
      .then((data) => setCustomers(data))
      .catch(() => {});
  };

  useEffect(() => {
    fetchCustomersFresh();
    // Use the shared catalog cache so we don't re-fetch products on every remount
    getProducts().then(setProducts);
    // Note: NewBill is the source of truth while user is editing.
    // We do NOT listen to cartUpdated here to avoid a feedback loop.
  }, []);

  // Refresh the customer dropdown when a new customer was created elsewhere
  // (voice flow, manual create, etc.) so the dropdown reflects it immediately.
  useEffect(() => {
    function onActivity() {
      const latest = getActivities()[0];
      if (latest && latest.entity === 'customer') {
        fetchCustomersFresh();
      } else if (latest && latest.entity === 'product') {
        getProducts().then(setProducts);
      }
    }
    window.addEventListener('voiceActivityChanged', onActivity);
    window.addEventListener('catalogChanged', onActivity);
    return () => {
      window.removeEventListener('voiceActivityChanged', onActivity);
      window.removeEventListener('catalogChanged', onActivity);
    };
  }, []);

  // Sync any changes back to localStorage so cart persists across navigations
  useEffect(() => {
    setCart(items);
  }, [items]);

  const updateItem = (idx, key, value) => {
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [key]: value } : item)));
  };

  const removeItem = (idx) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const addEmptyItem = () => {
    setItems((prev) => [...prev, { product: '', quantity: 1, price: 0 }]);
  };

  const clearBill = () => {
    setItems([]);
    clearCart();
  };

  const total = items.reduce((sum, item) => sum + item.quantity * item.price, 0);

  const handleProductSelect = (idx, productName) => {
    updateItem(idx, 'product', productName);
    const found = products.find((p) => p.name === productName);
    if (found) {
      updateItem(idx, 'price', found.price);
    }
  };

  const handleCustomerSelect = (value) => {
    setSelectedCustomerId(value);
    if (value === 'NEW') {
      setIsNewCustomer(true);
      setCustomer('');
      setPhone('');
    } else if (value === '') {
      setIsNewCustomer(false);
      setCustomer('');
      setPhone('');
    } else {
      setIsNewCustomer(false);
      const found = customers.find((c) => c.id === value);
      if (found) {
        setCustomer(found.name);
        setPhone(found.phone || '');
      }
    }
  };

  const handleSave = async () => {
    if (!customer.trim()) {
      alert('Please enter customer name.');
      return;
    }
    const phoneErr = getPhoneError(phone);
    if (phoneErr) {
      alert(phoneErr);
      return;
    }
    if (items.length === 0) {
      alert('Please add at least one item.');
      return;
    }

    const billData = {
      customerName: customer,
      customerPhone: phone,
      items: items.map((item) => ({
        product: item.product,
        quantity: item.quantity,
        price: item.price,
        total: item.quantity * item.price
      })),
      totalAmount: total
    };

    setSaving(true);
    try {
      if (isNewCustomer) {
        await fetch(`${API_BASE}/customers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: customer, phone: phone })
        });
      }

      const res = await fetch(`${API_BASE}/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(billData)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Failed to save bill');
      }

      const saved = await res.json();
      alert(`Bill saved successfully! Invoice: ${saved.invoiceNumber}`);
      setCustomer('');
      setPhone('');
      setSelectedCustomerId('');
      setIsNewCustomer(false);
      fetch(`${API_BASE}/customers`).then((r) => r.json()).then(setCustomers).catch(() => {});
      clearBill();
    } catch (err) {
      alert(`Error saving bill: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setCustomer('');
    setPhone('');
    clearBill();
  };

  // Listen for voice commands that target the bill (SAVE_BILL / DISCARD_BILL)
  useEffect(() => {
    function handleVoiceCommand(e) {
      const detail = e.detail || {};
      if (detail.action === 'SAVE_BILL') {
        handleSave();
      } else if (detail.action === 'DISCARD_BILL') {
        handleDiscard();
      }
    }
    window.addEventListener('voiceCommand', handleVoiceCommand);
    return () => window.removeEventListener('voiceCommand', handleVoiceCommand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, customer, phone, isNewCustomer]);

  // Listen for voice "add to bill" events so if NewBill is already open
  // the item appears live without a cart round-trip (which would also cause
  // a feedback loop with the cart-sync useEffect above).
  useEffect(() => {
    function handleVoiceAdd(e) {
      const { product, quantity, price } = e.detail || {};
      if (!product) return;
      setItems((prev) => {
        const idx = prev.findIndex((it) => it.product === product);
        if (idx !== -1) {
          return prev.map((it, i) =>
            i === idx ? { ...it, quantity: (Number(it.quantity) || 0) + (Number(quantity) || 1) } : it
          );
        }
        return [...prev, { product, quantity: Number(quantity) || 1, price: Number(price) || 0 }];
      });
    }
    window.addEventListener('voiceAddItem', handleVoiceAdd);
    return () => window.removeEventListener('voiceAddItem', handleVoiceAdd);
  }, []);

  // Lock the preview invoice number + date so they don't regenerate on every render.
  // The real, sequential invoice number is assigned by the backend on save.
  const [invoiceNumber] = useState(
    () => `INV-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9999)).padStart(4, '0')}`
  );
  const [today] = useState(
    () => new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' })
  );

  return (
    <div className="pageContainer">
      <div className="pageHeader">
        <div>
          <h1>New Bill</h1>
          <p>Transaction module</p>
        </div>
        <div className="invoiceMeta">
          <p>Invoice #{invoiceNumber}</p>
          <p>Date: {today}</p>
        </div>
      </div>

      <section className="card segment">
        <h3>Customer Info</h3>
        <div className="pmFormGrid">
          <label className="pmField pmFieldFull">
            <span>Select Customer <em>*</em></span>
            <select value={selectedCustomerId} onChange={(e) => handleCustomerSelect(e.target.value)}>
              <option value="">-- Select Customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ''}</option>
              ))}
              <option value="NEW">+ Add New Customer</option>
            </select>
          </label>

          {(isNewCustomer || selectedCustomerId) && (
            <>
              <label className="pmField">
                <span>Customer Name</span>
                <input
                  type="text"
                  placeholder="Full name"
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  disabled={!isNewCustomer}
                />
              </label>
              <label className="pmField">
                <span>Phone Number</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit number"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                  disabled={!isNewCustomer}
                />
                {isNewCustomer && (
                  <span style={{ fontSize: '0.7rem', color: phone && phone.length !== 10 ? '#d32f2f' : '#8a9bb8' }}>
                    {phone && phone.length !== 10
                      ? `Need 10 digits (currently ${phone.length})`
                      : 'Optional — must be 10 digits if provided'}
                  </span>
                )}
              </label>
            </>
          )}
        </div>
      </section>

      <section className="card segment">
        <div className="billItemsHeader">
          <h3>Items Selection</h3>
          <button onClick={addEmptyItem} className="primaryBtn billAddBtn">
            <span>+</span> Add Item
          </button>
        </div>

        {items.length === 0 ? (
          <div className="billEmptyState">
            <div className="billEmptyIcon">📋</div>
            <p>No items yet. Click "Add Item" to start building this bill.</p>
          </div>
        ) : (
          <div className="pmTableWrap" style={{ border: '1px solid #e5ecf6', borderRadius: '10px' }}>
            <table className="pmTable billItemsTable">
              <thead>
                <tr>
                  <th style={{ width: '45%' }}>Product</th>
                  <th style={{ width: '15%' }}>Quantity</th>
                  <th style={{ width: '15%' }}>Price (₹)</th>
                  <th style={{ width: '15%' }}>Total</th>
                  <th style={{ width: '10%', textAlign: 'right' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={idx}>
                    <td>
                      <select
                        className="billCellInput"
                        value={item.product}
                        onChange={(e) => handleProductSelect(idx, e.target.value)}
                      >
                        <option value="">-- Select Product --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.name}>
                            {p.name} (₹{p.price}{p.unit ? '/' + p.unit : ''})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="1"
                        className="billCellInput billNumberInput"
                        value={item.quantity}
                        onChange={(e) => updateItem(idx, 'quantity', Number(e.target.value))}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="billCellInput billNumberInput"
                        value={item.price}
                        onChange={(e) => updateItem(idx, 'price', Number(e.target.value))}
                      />
                    </td>
                    <td className="pmPrice">₹{(item.quantity * item.price).toFixed(2)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="iconActionBtn iconDanger" onClick={() => removeItem(idx)} title="Remove">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="totalBar">
        <div>
          <span>Total Amount Due</span>
          <strong>₹{total.toFixed(2)}</strong>
        </div>
        <div>
          <button className="saveBtn" onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save & Print Bill'}
          </button>
          <button className="ghostBtn" onClick={handleDiscard}>Discard Draft</button>
        </div>
      </section>
    </div>
  );
}
