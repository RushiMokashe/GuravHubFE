import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { addToCart, getCartCount } from '../utils/cart';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function ProductCatalog() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const activeCategory = searchParams.get('category');

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [cartCount, setCartCount] = useState(getCartCount());

  useEffect(() => {
    Promise.all([
      fetch(`${API_BASE}/products`).then((r) => r.ok ? r.json() : []),
      fetch(`${API_BASE}/categories`).then((r) => r.ok ? r.json() : [])
    ])
      .then(([p, c]) => {
        setProducts(p);
        setCategories(c);
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    const refreshCount = () => setCartCount(getCartCount());
    window.addEventListener('cartUpdated', refreshCount);
    return () => window.removeEventListener('cartUpdated', refreshCount);
  }, []);

  const handleAddToBill = (item) => {
    addToCart(item);
    setCartCount(getCartCount());
    setToast(`✓ ${item.name} added to bill`);
    setTimeout(() => setToast(''), 2000);
  };

  // Group products by category key
  const grouped = {};
  products.forEach((p) => {
    const key = p.category || 'uncategorized';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(p);
  });

  // Visible category keys
  const visibleKeys = activeCategory
    ? Object.keys(grouped).filter((k) => k === activeCategory)
    : Object.keys(grouped);

  const getCategoryMeta = (key) => {
    return categories.find((c) => c.key === key) || { name: key, tagline: '', icon: '📦' };
  };

  const activeMeta = activeCategory ? getCategoryMeta(activeCategory) : null;
  const heading = activeMeta ? activeMeta.name : 'Product Catalog';
  const description = activeMeta
    ? `Showing products in ${heading}.`
    : 'Manage your global inventory across all categories.';

  return (
    <div className="pageContainer">
      {toast && <div className="billToast">{toast}</div>}
      <div className="pageHeader pmHeader">
        <div>
          <h1>{heading}</h1>
          <p>{description}</p>
        </div>
        {cartCount > 0 && (
          <button
            type="button"
            className="cartIndicator"
            onClick={() => navigate('/new-bill')}
            title="Go to billing page"
          >
            🛒 <strong>{cartCount}</strong> item{cartCount !== 1 ? 's' : ''} in bill
            <span className="cartIndicatorArrow">→</span>
          </button>
        )}
      </div>

      {loading ? (
        <p>Loading catalog...</p>
      ) : visibleKeys.length === 0 ? (
        <p>No products yet. Add products in <strong>Manage Products</strong>.</p>
      ) : (
        <div className="catalogGrid">
          {visibleKeys.map((catKey) => {
            const meta = getCategoryMeta(catKey);
            const items = grouped[catKey];
            return (
              <section key={catKey} className="card categoryCard">
                <div className="categoryHeader">
                  <small>{meta.tagline || ''}</small>
                  <h3>{meta.icon || '📦'} {meta.name}</h3>
                </div>
                <div className="productCardGrid">
                  {items.map((item) => (
                    <div key={item.id} className="productCard">
                      <div className="productCardImage">
                        {item.image ? (
                          <img src={item.image} alt={item.name} className="productCardPhoto" />
                        ) : (
                          <span className="productCardIcon">{meta.icon || '📦'}</span>
                        )}
                      </div>
                      <div className="productCardName">{item.name}</div>
                      <div className="productCardPrice">
                        ₹{item.price}{item.unit ? <span className="productCardUnit">/{item.unit}</span> : null}
                      </div>
                      <button className="addBill" onClick={() => handleAddToBill(item)}>
                        + Add to Bill
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
