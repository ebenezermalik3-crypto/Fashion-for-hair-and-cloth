// script.js - shared product data and cart logic for the demo e-commerce site
(function() {
    // Default products (fallback). You can provide a `products.json` to override these.
    let PRODUCTS = [
        { id: 'p1', name: 'Silk Scarf', price: 29.99, image: 'images/6b1d8c16823edfb46e44973716b46859.jpg', desc: 'Lightweight silk scarf, perfect for styling.' },
        { id: 'p2', name: 'Hair Serum', price: 19.5, image: 'images/a9faac653e1bd321811f770a492e086a.jpg', desc: 'Nourishing serum for shiny hair.' },
        { id: 'p3', name: 'Denim Jacket', price: 79.0, image: 'images/ea9fc83cc50ae28bb155d35062731dbe.jpg', desc: 'Classic denim jacket for everyday wear.' },
        { id: 'p4', name: 'Pleated Dress', price: 64.5, image: 'images/c968248180cc7f38fbd2350397c3987c.jpg', desc: 'Elegant pleated dress for events.' }
    ];

    // Local override helpers: admin UI can save a JSON override to localStorage
    function getLocalProductsOverride() {
        try { const raw = localStorage.getItem('ffhc_products'); if (!raw) return null; const data = JSON.parse(raw); if (Array.isArray(data)) return data; } catch (e) {}
        return null;
    }

    function setLocalProductsOverride(data) {
        try { localStorage.setItem('ffhc_products', JSON.stringify(data)); return true; } catch (e) { return false; }
    }

    function clearLocalProductsOverride() { localStorage.removeItem('ffhc_products'); }

    // Responsive menu toggle for mobile/desktop
    window.toggleMenu = function() {
        var nav = document.getElementById('navbar');
        var btn = document.getElementById('nav-toggle');
        if (!nav) return;
        nav.classList.toggle('open');
        if (btn) {
            var expanded = nav.classList.contains('open');
            btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        }
    };

    // Attempt to load products.json from the site root (overrides default PRODUCTS)
    // Priority: localStorage override -> products.json fetch -> built-in defaults
    async function loadProductsJson() {
        // check local override first
        const local = getLocalProductsOverride();
        if (Array.isArray(local) && local.length > 0) {
            PRODUCTS = local;
            console.info('Products loaded from local override (localStorage)');
            return;
        }

        try {
            const res = await fetch('products.json', { cache: 'no-store' });
            if (!res.ok) return; // no file or error -> keep defaults
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
                // basic validation: ensure each product has id and name and price
                const valid = data.filter(p => p && p.id && p.name && typeof p.price === 'number');
                if (valid.length > 0) {
                    PRODUCTS = valid;
                    console.info('Products loaded from products.json');
                }
            }
        } catch (err) {
            console.info('No products.json found or failed to load:', err.message);
        }
    }

    // Utilities
    function formatCurrency(n) {
        return '₦' + n.toFixed(2);
    }

    function getCart() {
        try { return JSON.parse(localStorage.getItem('ffhc_cart') || '{}'); } catch (e) { return {}; }
    }

    function saveCart(cart) { localStorage.setItem('ffhc_cart', JSON.stringify(cart)); }

    function cartTotalQuantity() {
        const c = getCart();
        return Object.values(c).reduce((s, q) => s + q, 0);
    }

    function findProduct(id) { return PRODUCTS.find(p => p.id === id); }

    // Compute subtotal from the current cart and product prices
    function computeSubtotal() {
        const cart = getCart();
        return Object.keys(cart).reduce((sum, id) => {
            const p = findProduct(id) || { price: 0 };
            return sum + p.price * (cart[id] || 0);
        }, 0);
    }

    // Professional totals calculation
    function computeTotals() {
        const subtotal = computeSubtotal();
        const deliveryFee = 1500; // NGN flat rate delivery
        const discount = 0; // No discount by default
        const total = subtotal + deliveryFee - discount;
        return { subtotal, deliveryFee, discount, total };
    }

    // Helper to set Paystack config and optionally persist to localStorage
    function setPaystackConfig(newCfg, persist = true) {
        try {
            if (!newCfg || typeof newCfg !== 'object') return (window.ffhc && window.ffhc.paystack) || {};
            const merged = Object.assign({}, (window.ffhc && window.ffhc.paystack) || {}, newCfg);
            if (persist) localStorage.setItem('ffhc_paystack_config', JSON.stringify(merged));
            if (window.ffhc) window.ffhc.paystack = merged;
            return merged;
        } catch (e) {
            return (window.ffhc && window.ffhc.paystack) || {};
        }
    }

    // Load Paystack SDK if not already loaded (with retry)
    function ensurePaystackLoaded(_attempt = 1) {
        return new Promise((resolve, reject) => {
            if (window.PaystackPop && typeof window.PaystackPop.setup === 'function') return resolve();
            const s = document.createElement('script');
            s.src = 'https://js.paystack.co/v1/inline.js';
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => {
                if (_attempt < 2) {
                    setTimeout(() => ensurePaystackLoaded(_attempt + 1).then(resolve).catch(reject), 600);
                } else {
                    reject(new Error('Failed to load Paystack SDK'));
                }
            };
            document.head.appendChild(s);
        });
    }

    // Start Paystack payment using inline popup and backend verification
    async function startPaystackPayment(customer) {
        try {
            await ensurePaystackLoaded();
            const cfg = (window.ffhc && window.ffhc.paystack) || {};
            if (!cfg.publicKey) {
                alert('Paystack is not configured. Please set ffhc.paystack.publicKey');
                return;
            }
            const totals = computeTotals();
            if (!totals.total || totals.total <= 0) {
                alert('Your cart is empty.');
                return;
            }
            const amountKobo = Math.round(totals.total * 100);
            const ref = (cfg.makeRef ? cfg.makeRef() : ('FFHC-' + Date.now()));
            const channels = Array.isArray(cfg.allowedChannels) && cfg.allowedChannels.length ?
                cfg.allowedChannels : ['card', 'bank', 'ussd', 'qr', 'mobile_money', 'bank_transfer'];
            const handler = PaystackPop.setup({
                key: cfg.publicKey,
                email: customer.email,
                amount: amountKobo,
                currency: 'NGN',
                ref,
                channels,
                label: cfg.label || undefined,
                metadata: {
                    custom_fields: [
                        { display_name: 'Customer Name', variable_name: 'customer_name', value: customer.name },
                        { display_name: 'Phone', variable_name: 'phone', value: customer.phone || '' },
                        { display_name: 'Address', variable_name: 'address', value: customer.address || '' }
                    ],
                    cart: Object.entries(getCart()).map(([id, qty]) => ({ id, qty })),
                    deliveryFee: totals.deliveryFee,
                    discount: totals.discount,
                    total: totals.total
                },
                callback: async function(response) {
                    try {
                        if (cfg.verifyUrl) {
                            const vr = await fetch(cfg.verifyUrl, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ reference: response.reference, expectedAmount: totals.total, currency: 'NGN' })
                            });
                            if (!vr.ok) throw new Error('Verification request failed');
                            const vdata = await vr.json();
                            if (!vdata || !(vdata.status === true || vdata.verified === true)) throw new Error('Payment not verified');
                        } else {
                            console.warn('Paystack verifyUrl not set — skipping backend verification. Do not use this in production.');
                        }
                        // success
                        saveCart({});
                        updateCartBadge();
                        const cartRoot = document.getElementById('cart-root');
                        if (cartRoot) {
                            cartRoot.innerHTML = '<div class="cart-summary"><strong>Payment successful — thank you!</strong><p>Your order has been placed.</p><p><a href="index.html">Return to store</a></p></div>';
                        }
                    } catch (verr) {
                        console.error('Verification error:', verr);
                        alert('We could not verify your payment automatically. Please contact support with your reference: ' + response.reference);
                    }
                },
                onClose: function() {
                    const cartRoot = document.getElementById('cart-root');
                    if (cartRoot) {
                        const msg = document.createElement('div');
                        msg.className = 'cart-warning';
                        msg.innerHTML = '<strong>Payment canceled.</strong> You can try again when ready.';
                        cartRoot.prepend(msg);
                    }
                }
            });
            handler.openIframe();
        } catch (err) {
            console.error('Paystack init error:', err);
            alert('Unable to start Paystack payment. Please try again.');
        }
    }

    // Cart API
    function addToCart(id, qty = 1) {
        const cart = getCart();
        cart[id] = (cart[id] || 0) + qty;
        if (cart[id] < 1) delete cart[id];
        saveCart(cart);
        updateCartBadge();
    }

    function updateQuantity(id, qty) {
        const cart = getCart();
        if (qty > 0) cart[id] = qty;
        else delete cart[id];
        saveCart(cart);
        updateCartBadge();
    }

    function removeFromCart(id) {
        const cart = getCart();
        delete cart[id];
        saveCart(cart);
        updateCartBadge();
    }

    // Rendering helpers (shop)
    function renderProductGrid(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        container.innerHTML = '';
        PRODUCTS.forEach(p => {
            const card = document.createElement('article');
            card.className = 'product-card';
            card.innerHTML = `
        <a class="product-thumb" href="product.html?id=${encodeURIComponent(p.id)}">
          <img src="${p.image}" alt="${p.name}">
        </a>
        <div class="product-body">
          <h3>${p.name}</h3>
          <div class="price">${formatCurrency(p.price)}</div>
          <p class="desc">${p.desc}</p>
          <div class="actions">
            <button data-id="${p.id}" class="add-cart">Add to cart</button>
            <a class="view-detail" href="product.html?id=${encodeURIComponent(p.id)}">View</a>
          </div>
        </div>
      `;
            container.appendChild(card);
        });

        // attach add handlers
        container.querySelectorAll('.add-cart').forEach(btn => {
            btn.addEventListener('click', () => {
                addToCart(btn.dataset.id, 1);
                btn.textContent = 'Added';
                setTimeout(() => btn.textContent = 'Add to cart', 900);
            });
        });
    }

    // Cart page renderer
    function renderCartPage(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const cart = getCart();
        const ids = Object.keys(cart);
        if (ids.length === 0) { container.innerHTML = '<p>Your cart is empty.</p><p><a href="shop.html">Continue shopping</a></p>'; return; }

        const rows = ids.map(id => {
            const p = findProduct(id) || { name: id, price: 0, image: '' };
            const qty = cart[id] || 0;
            return `
        <div class="cart-row" data-id="${id}">
          <img src="${p.image}" alt="${p.name}" class="cart-thumb">
          <div class="cart-info">
            <div class="cart-name">${p.name}</div>
            <div class="cart-price">${formatCurrency(p.price)}</div>
            <div class="cart-controls">
              <button class="qty-minus">-</button>
              <input class="qty-input" type="number" min="1" value="${qty}">
              <button class="qty-plus">+</button>
              <button class="remove-item">Remove</button>
            </div>
          </div>
          <div class="cart-line-total">${formatCurrency(p.price * qty)}</div>
        </div>
      `;
        }).join('');

        const subtotal = ids.reduce((s, id) => { const p = findProduct(id) || { price: 0 }; return s + p.price * (getCart()[id] || 0); }, 0);
        const totals = computeTotals();

        container.innerHTML = `
            <div class="cart-list">${rows}</div>
            <div class="cart-summary">
                <div class="order-summary">
                    <h4>Order Summary</h4>
                    <div class="summary-line"><span>Subtotal</span><span>${formatCurrency(totals.subtotal)}</span></div>
                    <div class="summary-line"><span>Delivery</span><span>${formatCurrency(totals.deliveryFee)}</span></div>
                    <div class="summary-line"><span>Discount</span><span>-${formatCurrency(totals.discount)}</span></div>
                    <div class="summary-total"><span>Total</span><strong>${formatCurrency(totals.total)}</strong></div>
                </div>
                <form id="checkout-form">
                    <h4>Checkout</h4>
                    <div id="checkout-errors" class="error-text" aria-live="polite"></div>
                    <label>Full name<br><input required name="name" placeholder="Jane Doe"></label>
                    <label>Email<br><input required type="email" name="email" placeholder="jane@example.com"></label>
                    <label>Phone<br><input required name="phone" placeholder="+234... or 0..." ></label>
                    <label>Address<br><input required name="address" placeholder="Street, City, State"></label>
                    <div class="pay-actions">
                        <button type="submit" class="btn-primary">Place Order</button>
                    </div>
                </form>
                <div id="order-result" aria-live="polite"></div>
            </div>
        `;

        // attach handlers
        container.querySelectorAll('.qty-plus').forEach(b => b.addEventListener('click', e => {
            const id = row.dataset.id;
            const input = row.querySelector('.qty-input');
            input.value = Number(input.value) + 1;
            updateQuantity(id, Number(input.value));
            renderCartPage(containerId);
        }));
        container.querySelectorAll('.qty-minus').forEach(b => b.addEventListener('click', e => {
            const row = e.target.closest('.cart-row');
            const id = row.dataset.id;
            const input = row.querySelector('.qty-input');
            const newv = Math.max(1, Number(input.value) - 1);
            input.value = newv;
            updateQuantity(id, newv);
            renderCartPage(containerId);
        }));
        container.querySelectorAll('.qty-input').forEach(inp => inp.addEventListener('change', e => {
            const row = e.target.closest('.cart-row');
            const id = row.dataset.id;
            const newv = Math.max(1, Number(e.target.value) || 1);
            updateQuantity(id, newv);
            renderCartPage(containerId);
        }));
        container.querySelectorAll('.remove-item').forEach(b => b.addEventListener('click', e => {
            const row = e.target.closest('.cart-row');
            removeFromCart(row.dataset.id);
            renderCartPage(containerId);
        }));

        // checkout
        const form = container.querySelector('#checkout-form');


        form.addEventListener('submit', e => {
            e.preventDefault();
            const data = new FormData(form);
            document.getElementById('order-result').textContent = 'Placing order...';
            setTimeout(() => {
                // clear cart
                saveCart({});
                updateCartBadge();
                document.getElementById('order-result').innerHTML = '<strong>Order placed — thank you!</strong><p>Check your email for confirmation (demo).</p><p><a href="index.html">Return to store</a></p>';
                document.querySelector('.cart-list').remove();
                form.remove();
            }, 800);
        });
    }

    // Product detail page
    function renderProductDetail(containerId, id) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const p = findProduct(id);
        if (!p) { container.innerHTML = '<p>Product not found.</p>'; return; }
        container.innerHTML = `
      <div class="product-detail">
        <img src="${p.image}" alt="${p.name}">
        <div class="detail-body">
          <h2>${p.name}</h2>
          <div class="price">${formatCurrency(p.price)}</div>
          <p>${p.desc}</p>
          <div>
            <label>Qty <input id="pd-qty" type="number" min="1" value="1"></label>
            <button id="pd-add">Add to cart</button>
          </div>
        </div>
      </div>
    `;
        container.querySelector('#pd-add').addEventListener('click', () => {
            const q = Number(container.querySelector('#pd-qty').value) || 1;
            addToCart(id, q);
            container.querySelector('#pd-add').textContent = 'Added';
            setTimeout(() => container.querySelector('#pd-add').textContent = 'Add to cart', 800);
        });
    }

    // Header cart badge
    function updateCartBadge() {
        const el = document.getElementById('cart-count');
        if (!el) return;
        el.textContent = cartTotalQuantity();
    }

    // Nav active handling and image fallback (kept from earlier)
    function initNavActive() {
        const navLinks = document.querySelectorAll('#navbar a, .nav a');
        if (!navLinks || navLinks.length === 0) return;

        function normalizePath(href) { try { const url = new URL(href, location.origin); let p = url.pathname.split('/').pop(); if (!p) p = 'index.html'; return p; } catch (e) { return href; } }
        const current = (function() { let p = location.pathname.split('/').pop(); if (!p) p = 'index.html'; return p; })();
        navLinks.forEach(a => {
            const href = a.getAttribute('href') || '';
            if (normalizePath(href) === current) {
                a.classList.add('active');
                a.setAttribute('aria-current', 'page');
            } else {
                a.classList.remove('active');
                a.removeAttribute('aria-current');
            }
            a.addEventListener('click', (ev) => {
                navLinks.forEach(x => x.classList.remove('active'));
                a.classList.add('active');
                // allow default navigation; but as a safety, if default is prevented, navigate
                if (ev.defaultPrevented) {
                    const href2 = a.getAttribute('href');
                    if (href2) window.location.href = href2;
                }
            });

            // Touch fallback: some mobile browsers or overlays can swallow click events.
            a.addEventListener('touchend', (ev) => {
                // avoid double-activating on devices that also fire click after touchend
                ev.preventDefault();
                const href2 = a.getAttribute('href');
                if (href2) {
                    // set active state immediately for feedback
                    navLinks.forEach(x => x.classList.remove('active'));
                    a.classList.add('active');
                    window.location.href = href2;
                }
            });

            // Keyboard support: Enter should navigate when link is focused
            a.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter') {
                    const href2 = a.getAttribute('href');
                    if (href2) window.location.href = href2;
                }
            });
        });
    }

    function initImageFallback() {
        const imgs = document.querySelectorAll('img');
        if (!imgs) return;
        imgs.forEach(img => {
            img.addEventListener('error', () => {
                console.error('Image failed to load:', img.src);
                img.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><rect width="100%" height="100%" fill="%23f3f4f6"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="%239aa4a0" font-family="Arial" font-size="16">Image not available</text></svg>';
            });
            if (img.complete && img.naturalWidth === 0) { img.dispatchEvent(new Event('error')); }
        });
    }

    // Auto-init for pages (load products.json first if present)
    document.addEventListener('DOMContentLoaded', async() => {
        await loadProductsJson();
        initNavActive();
        initImageFallback();
        updateCartBadge();

        // Paystack uses inline popup with callbacks; no return URL handling here.

        // page-specific
        if (document.getElementById('product-grid')) renderProductGrid('product-grid');
        if (document.getElementById('cart-root')) renderCartPage('cart-root');
        const detailRoot = document.getElementById('product-root');
        if (detailRoot) {
            const url = new URL(location.href);
            const id = url.searchParams.get('id');
            renderProductDetail('product-root', id);
        }
    });

    // Expose some functions for console/debug and admin UI
    window.ffhc = {
        addToCart,
        getCart,
        get PRODUCTS() { return PRODUCTS; },
        reloadProducts: loadProductsJson,
        // local override API for admin UI
        setLocalProducts: setLocalProductsOverride,
        clearLocalProducts: clearLocalProductsOverride,
        getLocalProducts: getLocalProductsOverride,
        // Paystack configuration and helpers
        paystack: {
            // Replace with your Paystack public key
            publicKey: 'pk_test_xxx',
            label: 'Fashion for Hair & Cloth',
            allowedChannels: ['card', 'bank', 'ussd', 'qr', 'mobile_money', 'bank_transfer'],
            verifyUrl: ''
        },
        computeSubtotal,
        startPaystackPayment,
        computeTotals,
        setPaystack: (cfg, persist = true) => setPaystackConfig(cfg, persist),
        getPaystack: () => ({...window.ffhc.paystack }),
    };

    // Load persisted Paystack config if available
    try {
        const raw = localStorage.getItem('ffhc_paystack_config');
        if (raw) {
            const cfg = JSON.parse(raw);
            if (cfg && typeof cfg === 'object') {
                window.ffhc.paystack = {...window.ffhc.paystack, ...cfg };
            }
        }
    } catch (e) { /* ignore */ }

})();