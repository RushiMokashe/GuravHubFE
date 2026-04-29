import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = 'http://localhost:8080/api';

const TYPE_ICONS = {
  invoice: '📄',
  product: '📦',
  customer: '👤'
};

const TYPE_LABELS = {
  invoice: 'Invoice',
  product: 'Product',
  customer: 'Customer'
};

export default function GlobalSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [totalResults, setTotalResults] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const wrapperRef = useRef(null);
  const debounceRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function handleVoiceSearch(e) {
      const q = e.detail;
      if (typeof q === 'string' && q.trim()) {
        handleSearch(q.trim());
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('voiceSearch', handleVoiceSearch);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('voiceSearch', handleVoiceSearch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (value) => {
    setQuery(value);

    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (!value.trim()) {
      setResults([]);
      setTotalResults(0);
      setOpen(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(value.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setResults(data.results || []);
          setTotalResults(data.totalResults || 0);
          setOpen(true);
        }
      } catch (err) {
        console.error('Search failed:', err);
      } finally {
        setLoading(false);
      }
    }, 300);
  };

  const handleSelect = (item) => {
    setOpen(false);
    setQuery('');
    switch (item.type) {
      case 'invoice':
        navigate('/new-bill');
        break;
      case 'product':
        navigate('/catalog');
        break;
      case 'customer':
        navigate('/new-bill');
        break;
      default:
        break;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="globalSearchWrapper" ref={wrapperRef}>
      <input
        type="search"
        placeholder="Search invoices, products, customers..."
        value={query}
        onChange={(e) => handleSearch(e.target.value)}
        onFocus={() => { if (results.length > 0) setOpen(true); }}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <div className="searchDropdown">
          {loading ? (
            <div className="searchStatus">Searching...</div>
          ) : results.length > 0 ? (
            <>
              <div className="searchCount">{totalResults} result{totalResults !== 1 ? 's' : ''} found</div>
              {results.map((item, idx) => (
                <div key={idx} className="searchItem" onClick={() => handleSelect(item)}>
                  <span className="searchItemIcon">{TYPE_ICONS[item.type] || '🔍'}</span>
                  <div className="searchItemContent">
                    <div className="searchItemTitle">{item.title}</div>
                    <div className="searchItemSub">
                      <span className="searchItemType">{TYPE_LABELS[item.type]}</span>
                      {item.subtitle && <span> — {item.subtitle}</span>}
                    </div>
                  </div>
                  {item.extra && <span className="searchItemExtra">{item.extra}</span>}
                </div>
              ))}
            </>
          ) : (
            <div className="searchStatus">No results for "{query}"</div>
          )}
        </div>
      )}
    </div>
  );
}
