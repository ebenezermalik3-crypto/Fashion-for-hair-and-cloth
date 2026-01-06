/* global describe, it, beforeEach, afterEach */
const { expect } = chai;

function resetDOM() {
  // clone fixtures into body each test
  document.body.innerHTML = document.querySelector('#fixtures').innerHTML;
}

function stubLocalStorage() {
  const store = {};
  // ensure clean
  if (window.localStorage && window.localStorage.clear) {
    try { window.localStorage.clear(); } catch (_) {}
  }
  sinon.stub(window.localStorage, 'getItem').callsFake((k) => (k in store ? store[k] : null));
  sinon.stub(window.localStorage, 'setItem').callsFake((k, v) => { store[k] = String(v); });
  sinon.stub(window.localStorage, 'removeItem').callsFake((k) => { delete store[k]; });
  sinon.stub(window.localStorage, 'clear').callsFake(() => { Object.keys(store).forEach(k => delete store[k]); });
  return store;
}

function stubFetchOk(json) {
  return sinon.stub(window, 'fetch').resolves({ ok: true, json: async () => json });
}

function stubFetchFail() {
  return sinon.stub(window, 'fetch').rejects(new Error('not found'));
}

function wait(ms=0) { return new Promise(res => setTimeout(res, ms)); }

describe('FFHC script.js', () => {
  let clock;

  beforeEach(() => {
    resetDOM();
    stubLocalStorage();
    clock = sinon.useFakeTimers();
  });

  afterEach(() => {
    sinon.restore();
  });

  describe('formatCurrency', () => {
    it('should format with Naira symbol and 2 decimals', () => {
      expect(window.formatCurrency(123.4)).to.equal('₦123.40');
    });
  });

  describe('Cart operations', () => {
    it('should start with empty cart and update badge', () => {
      window.updateCartBadge();
      expect(document.getElementById('cart-count').textContent).to.equal('0');
    });

    it('should add to cart and persist quantity', () => {
      window.addToCart('p1', 2);
      const cart = JSON.parse(window.localStorage.getItem('ffhc_cart'));
      expect(cart).to.deep.equal({ p1: 2 });
      expect(document.getElementById('cart-count').textContent).to.equal('2');
    });

    it('should update quantity and remove when set to 0 or less', () => {
      window.addToCart('p1', 2);
      window.updateQuantity('p1', 1);
      let cart = JSON.parse(window.localStorage.getItem('ffhc_cart'));
      expect(cart.p1).to.equal(1);

      window.updateQuantity('p1', 0);
      cart = JSON.parse(window.localStorage.getItem('ffhc_cart'));
      expect(cart.p1).to.equal(undefined);
      expect(document.getElementById('cart-count').textContent).to.equal('0');
    });

    it('should remove from cart', () => {
      window.addToCart('p1', 3);
      window.removeFromCart('p1');
      const cart = JSON.parse(window.localStorage.getItem('ffhc_cart'));
      expect(cart).to.deep.equal({});
      expect(document.getElementById('cart-count').textContent).to.equal('0');
    });
  });

  describe('Product rendering', () => {
    it('should render product grid from defaults', () => {
      window.renderProductGrid('product-grid');
      const cards = document.querySelectorAll('.product-card');
      expect(cards.length).to.be.greaterThan(0);
      // Each card should have an Add to cart button
      expect(cards[0].querySelector('.add-cart')).to.exist;
    });

    it('should handle add-to-cart click from grid', async () => {
      window.renderProductGrid('product-grid');
      const btn = document.querySelector('.product-card .add-cart');
      btn.click();
      // Added async UI change
      await wait(0);
      expect(document.getElementById('cart-count').textContent).to.equal('1');
      expect(btn.textContent).to.equal('Added');
      clock.tick(1000);
      await wait(0);
      expect(btn.textContent).to.equal('Add to cart');
    });
  });

  describe('Cart page rendering', () => {
    it('should show empty state when no items', () => {
      window.renderCartPage('cart-root');
      expect(document.querySelector('#cart-root').textContent).to.include('Your cart is empty');
    });

    it('should render items and support quantity controls', async () => {
      window.addToCart('p1', 1);
      window.renderCartPage('cart-root');
      const plus = document.querySelector('.qty-plus');
      plus.click();
      await wait(0);
      // rerender updates to 2
      expect(document.querySelector('.qty-input').value).to.equal('2');

      const minus = document.querySelector('.qty-minus');
      minus.click();
      await wait(0);
      expect(document.querySelector('.qty-input').value).to.equal('1');

      const remove = document.querySelector('.remove-item');
      remove.click();
      await wait(0);
      expect(document.querySelector('#cart-root').textContent).to.include('Your cart is empty');
    });

    it('should clear cart on checkout submit and show success', async () => {
      window.addToCart('p1', 2);
      window.renderCartPage('cart-root');
      const form = document.querySelector('#checkout-form');
      form.dispatchEvent(new Event('submit'));
      // emulate setTimeout 800ms
      clock.tick(800);
      await wait(0);
      expect(JSON.parse(window.localStorage.getItem('ffhc_cart'))).to.deep.equal({});
      expect(document.getElementById('order-result').textContent).to.include('Order placed');
    });
  });

  describe('loadProductsJson', () => {
    it('should load products from localStorage override when present', async () => {
      const override = [{ id: 'x', name: 'X', price: 1, image: '', desc: '' }];
      window.localStorage.setItem('ffhc_products', JSON.stringify(override));
      await window.ffhc.reloadProducts();
      const list = window.ffhc.PRODUCTS;
      expect(list).to.deep.equal(override);
    });

    it('should fallback to fetch products.json when no override', async () => {
      const fake = [ { id: 'p9', name: 'Nine', price: 9, image: '', desc: '' } ];
      const f = stubFetchOk(fake);
      // ensure no override present
      window.localStorage.removeItem('ffhc_products');
      await window.ffhc.reloadProducts();
      expect(window.ffhc.PRODUCTS).to.deep.equal(fake);
      f.restore();
    });

    it('should keep defaults when fetch fails', async () => {
      const before = window.ffhc.PRODUCTS.slice();
      const f = stubFetchFail();
      await window.ffhc.reloadProducts();
      expect(window.ffhc.PRODUCTS).to.deep.equal(before);
      f.restore();
    });
  });

  describe('Navigation active state', () => {
    it('should set active link based on current page', () => {
      // Make one link match the current file name
      const fname = location.pathname.split('/').pop() || 'index.html';
      document.getElementById('lnk-index').setAttribute('href', fname);
      window.initNavActive();
      expect(document.getElementById('lnk-index').classList.contains('active')).to.equal(true);
      expect(document.getElementById('lnk-shop').classList.contains('active')).to.equal(false);
    });
  });

  describe('Image fallback', () => {
    it('should replace broken images with placeholder', async () => {
      const img = document.createElement('img');
      img.src = 'bad.png';
      document.body.appendChild(img);
      const errorSpy = sinon.spy(console, 'error');
      window.initImageFallback();
      // manually trigger error
      img.dispatchEvent(new Event('error'));
      await wait(0);
      expect(errorSpy.called).to.equal(true);
      expect(img.src.startsWith('data:image/svg+xml')).to.equal(true);
    });
  });
});
