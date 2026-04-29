// LocalStorage-based cart utility — persists pending bill items across page navigations
const CART_KEY = 'pendingBillItems';

export function getCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function setCart(items) {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
  // Notify all listeners (other tabs/components) that the cart changed
  window.dispatchEvent(new CustomEvent('cartUpdated'));
}

export function addToCart(product, qty = 1) {
  const quantity = Math.max(1, Number(qty) || 1);
  const items = getCart();
  const existingIdx = items.findIndex((i) => i.product === product.name);
  if (existingIdx !== -1) {
    items[existingIdx].quantity += quantity;
  } else {
    items.push({
      product: product.name,
      quantity,
      price: Number(product.price) || 0
    });
  }
  setCart(items);
  return items;
}

export function clearCart() {
  setCart([]);
}

export function getCartCount() {
  return getCart().reduce((sum, item) => sum + item.quantity, 0);
}
