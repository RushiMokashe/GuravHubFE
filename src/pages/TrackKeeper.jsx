import { useState, useEffect } from 'react';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

// Map inventory categories to their natural unit
const getUnit = (item) => {
  if (item.unit) return item.unit;
  const title = (item.categoryTitle || '').toLowerCase();
  if (title.includes('masala') || title.includes('spice')) return 'kg';
  if (title.includes('dry fruit') || title.includes('nut')) return 'kg';
  if (title.includes('solar') || title.includes('panel')) return 'units';
  if (title.includes('cctv') || title.includes('camera')) return 'units';
  return 'units';
};

export default function TrackKeeper() {
  const [inventoryData, setInventoryData] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);

  // Report modal
  const [showReport, setShowReport] = useState(false);
  const [report, setReport] = useState(null);
  const [generatingReport, setGeneratingReport] = useState(false);

  // Warehouse modal
  const [showWarehouseModal, setShowWarehouseModal] = useState(false);
  const [warehouseForm, setWarehouseForm] = useState({ name: '', location: '', capacityPercent: 0 });
  const [editingWarehouse, setEditingWarehouse] = useState(null);

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    function handleVoiceCommand(e) {
      if (e.detail?.action === 'OPEN_ADD_WAREHOUSE') {
        setShowWarehouseModal(true);
        setEditingWarehouse(null);
        setWarehouseForm({ name: '', location: '', capacityPercent: 0 });
      }
    }
    window.addEventListener('voiceCommand', handleVoiceCommand);
    return () => window.removeEventListener('voiceCommand', handleVoiceCommand);
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [invRes, whRes] = await Promise.all([
        fetch(`${API_BASE}/inventory`),
        fetch(`${API_BASE}/warehouses`)
      ]);
      if (invRes.ok) setInventoryData(await invRes.json());
      if (whRes.ok) setWarehouses(await whRes.json());
    } catch (err) {
      console.error('Failed to fetch data:', err);
    } finally {
      setLoading(false);
    }
  };

  const totalSold = inventoryData.reduce((sum, item) => sum + item.sold, 0);
  const totalRemaining = inventoryData.reduce((sum, item) => sum + item.remaining, 0);
  const totalValuation = (totalSold + totalRemaining) * 50;

  // Generate Report
  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    try {
      const res = await fetch(`${API_BASE}/reports/generate`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to generate report');
      const data = await res.json();
      setReport(data);
      setShowReport(true);
    } catch (err) {
      alert('Error generating report: ' + err.message);
    } finally {
      setGeneratingReport(false);
    }
  };

  // Warehouse CRUD
  const handleSaveWarehouse = async () => {
    try {
      const url = editingWarehouse
        ? `${API_BASE}/warehouses/${editingWarehouse.id}`
        : `${API_BASE}/warehouses`;
      const method = editingWarehouse ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(warehouseForm)
      });
      if (!res.ok) throw new Error('Failed to save warehouse');

      setWarehouseForm({ name: '', location: '', capacityPercent: 0 });
      setEditingWarehouse(null);
      fetchData();
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  const handleEditWarehouse = (wh) => {
    setEditingWarehouse(wh);
    setWarehouseForm({ name: wh.name, location: wh.location, capacityPercent: wh.capacityPercent });
  };

  const handleDeleteWarehouse = async (id) => {
    if (!confirm('Delete this warehouse?')) return;
    try {
      await fetch(`${API_BASE}/warehouses/${id}`, { method: 'DELETE' });
      fetchData();
    } catch (err) {
      alert('Error deleting warehouse: ' + err.message);
    }
  };

  const handleRestock = async (id) => {
    const quantity = prompt('Enter restock quantity:');
    if (!quantity || isNaN(quantity)) return;
    try {
      const res = await fetch(`${API_BASE}/inventory/${id}/restock`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: parseInt(quantity) })
      });
      if (!res.ok) throw new Error('Failed to restock');
      fetchData();
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  if (loading) {
    return (
      <div className="pageContainer">
        <p>Loading inventory data...</p>
      </div>
    );
  }

  return (
    <div className="pageContainer">
      <div className="pageHeader">
        <div>
          <h1>Storage Track Keeper</h1>
          <p>Real-time inventory management and sales tracking for your global stock assets.</p>
        </div>
      </div>

      <div className="cardsRow">
        <section className="card valuationCard">
          <strong>${totalValuation.toLocaleString()}</strong>
          <span>Global valuation</span>
          <small>{inventoryData.length} categories tracked</small>
        </section>
        <section className="card recentCard">
          <strong>{totalSold.toLocaleString()} Units</strong>
          <span>Total Sold</span>
          <small>{totalRemaining.toLocaleString()} units remaining in stock</small>
        </section>
      </div>

      <div className="categoryGrid">
        {inventoryData.map((item) => (
          <section key={item.id} className="card categoryStat">
            <h4>{item.categoryTitle}</h4>
            <p>{item.remaining} {getUnit(item)} remaining</p>
            <p>{item.sold} {getUnit(item)} total sold</p>
            <span className={`statusBadge ${item.status === 'Normal' || item.status === 'OK' ? 'ok' : 'warn'}`}>
              {item.status}
            </span>
            <button className="alertBtn" onClick={() => handleRestock(item.id)}>Restock Now</button>
          </section>
        ))}
      </div>

      {/* Warehouse section */}
      <section className="card warehouseCard">
        <h3>Warehouses ({warehouses.length})</h3>
        {warehouses.length > 0 ? (
          warehouses.map((wh) => (
            <div key={wh.id} className="warehouseRow">
              <div>
                <strong>{wh.name}</strong>
                <span> — {wh.location || 'No location'}</span>
                <small> | Capacity: {wh.capacityPercent}% | {wh.status}</small>
              </div>
            </div>
          ))
        ) : (
          <p>No warehouses configured. Add one below.</p>
        )}
        <div className="warehouseActions">
          <button onClick={handleGenerateReport} disabled={generatingReport}>
            {generatingReport ? 'Generating...' : 'Generate Report'}
          </button>
          <button onClick={() => { setShowWarehouseModal(true); setEditingWarehouse(null); setWarehouseForm({ name: '', location: '', capacityPercent: 0 }); }}>
            Manage Locations
          </button>
        </div>
      </section>

      {/* Report Modal */}
      {showReport && report && (
        <div className="modalOverlay" onClick={() => setShowReport(false)}>
          <div className="modalContent reportModal" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h2>Inventory Report</h2>
              <button className="modalClose" onClick={() => setShowReport(false)}>✕</button>
            </div>
            <div className="reportMeta">
              <p><strong>Report #:</strong> {report.reportNumber}</p>
              <p><strong>Generated:</strong> {new Date(report.generatedAt).toLocaleString()}</p>
              <p><strong>Type:</strong> {report.type}</p>
            </div>
            <div className="reportStats">
              <div className="reportStat">
                <strong>${report.totalValuation?.toLocaleString()}</strong>
                <span>Total Valuation</span>
              </div>
              <div className="reportStat">
                <strong>{report.totalUnitsSold}</strong>
                <span>Units Sold</span>
              </div>
              <div className="reportStat">
                <strong>{report.totalUnitsRemaining}</strong>
                <span>Units Remaining</span>
              </div>
            </div>
            {report.categories && report.categories.length > 0 && (
              <>
                <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', fontSize: '1rem', color: '#0a2246' }}>
                  Category Breakdown
                </h3>
                <div className="pmTableWrap" style={{ border: '1px solid #e5ecf6', borderRadius: '10px' }}>
                  <table className="pmTable">
                    <thead>
                      <tr><th>Category</th><th>Sold</th><th>Remaining</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {report.categories.map((cat, idx) => (
                        <tr key={idx}>
                          <td><strong>{cat.categoryTitle}</strong></td>
                          <td>{cat.sold}</td>
                          <td>{cat.remaining}</td>
                          <td>
                            <span className={`statusBadge ${cat.status === 'Normal' || cat.status === 'OK' ? 'ok' : 'warn'}`}>
                              {cat.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {report.warehouses && report.warehouses.length > 0 && (
              <>
                <h3 style={{ marginTop: '1rem', marginBottom: '0.5rem', fontSize: '1rem', color: '#0a2246' }}>
                  Warehouse Summary
                </h3>
                <div className="pmTableWrap" style={{ border: '1px solid #e5ecf6', borderRadius: '10px' }}>
                  <table className="pmTable">
                    <thead>
                      <tr><th>Name</th><th>Capacity</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {report.warehouses.map((wh, idx) => (
                        <tr key={idx}>
                          <td><strong>{wh.name}</strong></td>
                          <td>{wh.capacityPercent}%</td>
                          <td>
                            <span className={`statusBadge ${wh.status === 'Active' ? 'ok' : 'warn'}`}>
                              {wh.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Warehouse Management Modal */}
      {showWarehouseModal && (
        <div className="modalOverlay" onClick={() => setShowWarehouseModal(false)}>
          <div className="modalContent" onClick={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h2>Manage Locations</h2>
              <button className="modalClose" onClick={() => setShowWarehouseModal(false)}>✕</button>
            </div>

            <div className="whFormSection">
              <h3>{editingWarehouse ? 'Edit Warehouse' : 'Add New Warehouse'}</h3>
              <div className="pmFormGrid">
                <label className="pmField">
                  <span>Warehouse Name <em>*</em></span>
                  <input
                    type="text"
                    placeholder="e.g. Main Warehouse A"
                    value={warehouseForm.name}
                    onChange={(e) => setWarehouseForm({ ...warehouseForm, name: e.target.value })}
                  />
                </label>
                <label className="pmField">
                  <span>Location</span>
                  <input
                    type="text"
                    placeholder="City, Address"
                    value={warehouseForm.location}
                    onChange={(e) => setWarehouseForm({ ...warehouseForm, location: e.target.value })}
                  />
                </label>
                <label className="pmField pmFieldFull">
                  <span>Capacity Used (%)</span>
                  <input
                    type="number"
                    placeholder="0-100"
                    min="0"
                    max="100"
                    value={warehouseForm.capacityPercent}
                    onChange={(e) => setWarehouseForm({ ...warehouseForm, capacityPercent: Number(e.target.value) })}
                  />
                </label>
              </div>
              <div className="pmFormActions" style={{ borderTop: 'none', marginTop: '0.5rem', paddingTop: '0.5rem' }}>
                {editingWarehouse && (
                  <button className="ghostBtn" onClick={() => { setEditingWarehouse(null); setWarehouseForm({ name: '', location: '', capacityPercent: 0 }); }}>
                    Cancel Edit
                  </button>
                )}
                <button className="primaryBtn" onClick={handleSaveWarehouse}>
                  {editingWarehouse ? 'Update Warehouse' : '+ Add Warehouse'}
                </button>
              </div>
            </div>

            {warehouses.length > 0 && (
              <>
                <h3 style={{ marginTop: '1.2rem', marginBottom: '0.5rem', fontSize: '1rem', color: '#0a2246' }}>
                  Existing Warehouses ({warehouses.length})
                </h3>
                <div className="pmTableWrap" style={{ border: '1px solid #e5ecf6', borderRadius: '10px' }}>
                  <table className="pmTable">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Location</th>
                        <th>Capacity</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {warehouses.map((wh) => (
                        <tr key={wh.id}>
                          <td>
                            <div className="pmProductCell">
                              <div className="pmProductIcon">🏢</div>
                              <div>
                                <div className="pmProductName">{wh.name}</div>
                              </div>
                            </div>
                          </td>
                          <td>{wh.location || <span style={{ color: '#9aa8bc' }}>—</span>}</td>
                          <td>
                            <div className="whCapacityCell">
                              <div className="whCapacityBar">
                                <div className="whCapacityFill" style={{ width: `${Math.min(wh.capacityPercent, 100)}%` }}></div>
                              </div>
                              <span>{wh.capacityPercent}%</span>
                            </div>
                          </td>
                          <td>
                            <span className={`statusBadge ${wh.status === 'Active' ? 'ok' : 'warn'}`}>
                              {wh.status || 'Active'}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button className="iconActionBtn" onClick={() => handleEditWarehouse(wh)} title="Edit">✎</button>
                            <button className="iconActionBtn iconDanger" onClick={() => handleDeleteWarehouse(wh.id)} title="Delete">🗑</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
