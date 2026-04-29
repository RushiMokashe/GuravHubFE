import { addToCart, clearCart } from '../utils/cart';
import { speak } from './useVoiceAssistant';
import { invalidateProducts, invalidateCategories } from '../utils/catalogCache';
import { recordActivity } from '../utils/recentActivity';

// Fire an action event after giving the target route a moment to mount.
// The page-level useEffect listener sees it and opens the right modal.
function fireDeferredVoiceCommand(action, delay = 350) {
  setTimeout(() => {
    window.dispatchEvent(new CustomEvent('voiceCommand', { detail: { action } }));
  }, delay);
}

/**
 * Executes a parsed intent. Returns a { ok, message } result for UI feedback.
 * Caller provides a context object:
 *   { navigate, products, logout }
 */
export async function executeIntent(intent, ctx = {}) {
  if (!intent) return { ok: false, message: "I didn't catch that." };

  // Lightweight debug trace — visible in the browser console so mismatches are easy to diagnose
  if (typeof console !== 'undefined') {
    console.log('[voice] intent:', intent, 'products:', ctx.products?.length ?? 0);
  }

  switch (intent.action) {
    case 'ADD_TO_BILL': {
      const { product, productName, quantity } = intent;
      if (!product) {
        const available = (ctx.products || []).map((p) => p.name).slice(0, 6).join(', ');
        const msg = available
          ? `I couldn't find "${productName}". Available: ${available}${ctx.products.length > 6 ? '...' : ''}`
          : `No products loaded yet. Please try again in a moment.`;
        speak("I couldn't find that product.");
        return { ok: false, message: msg };
      }
      const qty = Math.max(1, Number(quantity) || 1);

      // Single write to localStorage for persistence
      addToCart({ name: product.name, price: product.price }, qty);

      // Broadcast so NewBill can update its mounted UI directly (avoids cart round-trip loops)
      window.dispatchEvent(
        new CustomEvent('voiceAddItem', {
          detail: { product: product.name, quantity: qty, price: Number(product.price) || 0 }
        })
      );

      if (ctx.navigate) ctx.navigate('/new-bill');
      const msg = `Added ${qty} × ${product.name} to your bill.`;
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'NAVIGATE': {
      if (!ctx.navigate) return { ok: false, message: 'Navigation unavailable.' };
      ctx.navigate(intent.path);
      const msg = `Opening ${intent.label || intent.path}.`;
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'SEARCH': {
      // Route to the page and pass a query param so a listener/search bar can pick it up.
      // We fire a custom event the top-bar GlobalSearch can subscribe to.
      const { query } = intent;
      if (ctx.navigate) ctx.navigate('/');
      window.dispatchEvent(new CustomEvent('voiceSearch', { detail: query }));
      const msg = `Searching for ${query}.`;
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'SAVE_BILL': {
      // Let the NewBill page handle the actual save — we dispatch a global event
      window.dispatchEvent(new CustomEvent('voiceCommand', { detail: { action: 'SAVE_BILL' } }));
      const msg = 'Saving the bill.';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'DISCARD_BILL': {
      clearCart();
      window.dispatchEvent(new CustomEvent('voiceCommand', { detail: { action: 'DISCARD_BILL' } }));
      const msg = 'Bill discarded.';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'LOGOUT': {
      if (ctx.logout) ctx.logout();
      speak('Logging out.');
      return { ok: true, message: 'Logging out.' };
    }

    case 'OPEN_ADD_PRODUCT': {
      if (ctx.navigate) ctx.navigate('/products');
      fireDeferredVoiceCommand('OPEN_ADD_PRODUCT');
      const msg = 'Opening add-product form.';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'OPEN_ADD_CUSTOMER': {
      if (ctx.navigate) ctx.navigate('/customers');
      fireDeferredVoiceCommand('OPEN_ADD_CUSTOMER');
      const msg = 'Opening add-customer form.';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'OPEN_ADD_CATEGORY': {
      if (ctx.navigate) ctx.navigate('/categories');
      fireDeferredVoiceCommand('OPEN_ADD_CATEGORY');
      const msg = 'Opening add-category form.';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'OPEN_ADD_WAREHOUSE': {
      if (ctx.navigate) ctx.navigate('/track-keeper');
      fireDeferredVoiceCommand('OPEN_ADD_WAREHOUSE');
      const msg = 'Opening warehouse manager.';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'CREATE_PRODUCT_ONESHOT': {
      // Gemini extracted name + price + category in one go — post directly.
      const { name, price, categoryHint } = intent;
      if (!name || price == null || isNaN(Number(price))) {
        // Missing required fields — fall through to the conversational flow
        // so the user can fill the gaps by voice. The VoiceAssistant handles
        // OPEN_ADD_PRODUCT by starting CREATE_PRODUCT flow.
        const msg = "I need a product name and price. Let's do it step by step.";
        speak(msg);
        return { ok: false, message: msg, fallbackAction: 'OPEN_ADD_PRODUCT' };
      }
      const categories = ctx.categories || [];
      const hint = (categoryHint || '').toLowerCase().trim();
      const matchedCat = hint
        ? categories.find(
            (c) =>
              c.name?.toLowerCase() === hint ||
              c.key?.toLowerCase() === hint ||
              c.name?.toLowerCase().includes(hint) ||
              hint.includes(c.name?.toLowerCase() || '__nope__')
          ) || categories[0]
        : categories[0];

      if (!matchedCat) {
        const msg = 'No categories exist yet. Please create a category first.';
        speak(msg);
        return { ok: false, message: msg };
      }

      const payload = {
        name: name.trim(),
        price: Number(price),
        category: matchedCat.key,
        unit: matchedCat.unit || 'units'
      };
      console.log('[voice] POST /products payload:', payload);

      try {
        const res = await fetch('http://localhost:8080/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          throw new Error(`Save failed (${res.status}): ${errBody.slice(0, 150)}`);
        }
        const saved = await res.json();
        invalidateProducts();
        recordActivity({
          kind: 'created',
          entity: 'product',
          id: saved.id,
          name: saved.name,
          extra: { price: saved.price, category: matchedCat.name }
        });
        if (ctx.navigate) ctx.navigate('/products');
        const msg = `Added ${saved.name} at ₹${saved.price} in ${matchedCat.name}.`;
        speak(msg);
        return { ok: true, message: msg };
      } catch (err) {
        speak('Failed to save product.');
        return { ok: false, message: err.message };
      }
    }

    case 'CREATE_CUSTOMER_ONESHOT': {
      const { name, phone, email } = intent;
      if (!name) {
        const msg = "I need a customer name. Let's do it step by step.";
        speak(msg);
        return { ok: false, message: msg, fallbackAction: 'OPEN_ADD_CUSTOMER' };
      }
      const cleanPhone = (phone || '').replace(/\D/g, '').slice(0, 10);
      try {
        const payload = {
          name: name.trim(),
          phone: cleanPhone,
          email: email || ''
        };
        console.log('[voice] POST /customers payload:', payload);
        const res = await fetch('http://localhost:8080/api/customers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          throw new Error(`Save failed (${res.status}): ${errBody.slice(0, 150)}`);
        }
        const saved = await res.json();
        recordActivity({
          kind: 'created',
          entity: 'customer',
          id: saved.id,
          name: saved.name,
          extra: { phone: saved.phone || '' }
        });
        if (ctx.navigate) ctx.navigate('/customers');
        const msg = `Customer ${saved.name} saved.`;
        speak(msg);
        return { ok: true, message: msg };
      } catch (err) {
        speak('Failed to save customer.');
        return { ok: false, message: err.message };
      }
    }

    case 'CREATE_CATEGORY_ONESHOT': {
      const { name, tagline, unit } = intent;
      if (!name) {
        const msg = "I need a category name. Let's do it step by step.";
        speak(msg);
        return { ok: false, message: msg, fallbackAction: 'OPEN_ADD_CATEGORY' };
      }
      const normalizedUnit = (() => {
        const u = (unit || '').toLowerCase();
        if (/kg|kilo/.test(u)) return 'kg';
        if (/litre|liter|ltr|litter/.test(u)) return 'litre';
        if (/gram|gm/.test(u)) return 'gram';
        if (/pack/.test(u)) return 'pack';
        return 'units';
      })();
      try {
        const payload = {
          name: name.trim(),
          tagline: (tagline || '').trim(),
          unit: normalizedUnit,
          icon: '📦'
        };
        console.log('[voice] POST /categories payload:', payload);
        const res = await fetch('http://localhost:8080/api/categories', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          const errBody = await res.text().catch(() => '');
          throw new Error(`Save failed (${res.status}): ${errBody.slice(0, 150)}`);
        }
        const saved = await res.json();
        invalidateCategories();
        recordActivity({
          kind: 'created',
          entity: 'category',
          id: saved.id,
          name: saved.name,
          extra: { unit: normalizedUnit }
        });
        if (ctx.navigate) ctx.navigate('/categories');
        const msg = `Category ${saved.name} created with unit ${normalizedUnit}.`;
        speak(msg);
        return { ok: true, message: msg };
      } catch (err) {
        speak('Failed to save category.');
        return { ok: false, message: err.message };
      }
    }

    case 'ANSWER': {
      const msg = intent.text || '';
      if (msg) speak(msg);
      return { ok: true, message: msg || 'Done.' };
    }

    case 'HELP': {
      const msg = 'Try saying "add kashmiri turmeric to bill", "open products", "search for ganesh", "save bill", or "go to dashboard".';
      speak(msg);
      return { ok: true, message: msg };
    }

    case 'UNKNOWN':
    default: {
      const msg = `Sorry, I didn't understand${intent.raw ? `: "${intent.raw}"` : ''}.`;
      speak("Sorry, I didn't understand.");
      return { ok: false, message: msg };
    }
  }
}
