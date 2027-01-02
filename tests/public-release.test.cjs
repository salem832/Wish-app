const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc=/.test(match[1])).map(match => match[2]);
const source = scripts.join('\n');
const releaseSettings = source.split('\n').filter(line =>
  /^(const WISH_INTERNAL_TEST_TOOLS_ENABLED|const demoPosts)=/.test(line)).join('\n');

function declaration(name) {
  const start = source.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.notEqual(start, -1, 'Missing function: ' + name);
  const lines = source.slice(start).split('\n');
  let code = '';
  for (const line of lines) {
    code += line + '\n';
    try { new vm.Script(code); return code; } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  throw new Error('Cannot parse function: ' + name);
}

function sandbox(names, globals = {}) {
  const context = vm.createContext({ URL, console, ...globals });
  vm.runInContext(releaseSettings + '\n' + names.map(declaration).join('\n'), context);
  return context;
}

test('all inline scripts parse', () => {
  assert.equal(scripts.length, 3);
  scripts.forEach(script => new vm.Script(script));
});

test('internal order, sales and supplier experiments cause no side effects', async () => {
  const names = ['addSupplierDemo', 'loadWishDemoSales', 'createWishDemoSale',
    'updateWishDemoStatus', 'openWishDemoOrders', 'wishDemoCartAuthChanged',
    'addWishDemoCartItem', 'removeWishDemoCartItem', 'renderWishDemoCart',
    'submitWishDemoCart', 'verifyWishDemoCartOrders', 'diagnoseWishDemoOrder',
    'wishDemoOrdersAuthChanged', 'loadWishDemoOrders', 'createWishDemoOrder',
    'manageWishDemoOrder', 'updateWishMarketOrderControls'];
  const fail = new Proxy({}, { get() { throw new Error('Unexpected side effect'); } });
  const context = sandbox(names, { document: fail, wishAuthClient: fail, window: fail });
  for (const name of names) assert.equal(await context[name]('test-product'), false, name);
});

test('public feed preserves user content and does not add fictional posts', () => {
  let rendered;
  const context = sandbox(['refreshWISHPosts'], {
    localVideoPosts: [{ id: 'local-preview' }], cloudVideoPosts: [{ id: 'published' }],
    posts: [], renderFeed() { rendered = context.posts.map(post => post.id); }
  });
  context.refreshWISHPosts();
  assert.deepEqual(Array.from(rendered), ['local-preview', 'published']);
});

function classes() {
  const state = new Set();
  return { contains: name => state.has(name), add: name => state.add(name),
    toggle(name, enabled) { enabled ? state.add(name) : state.delete(name); } };
}

test('opening the obsolete internal cart routes to the public market', () => {
  const sections = ['feed', 'market', 'cart', 'profile'].map(id => ({ id, classList: classes() }));
  const market = sections.find(section => section.id === 'market');
  let marketLoads = 0;
  const context = sandbox(['openPage'], {
    document: { querySelectorAll(selector) { return selector === 'section' ? sections : []; } },
    window: { scrollTo() {} }, showToast() {}, stopWishFeedPlayback() {},
    renderWishConnectionNotice() {}, loadMarketProducts() { marketLoads++; }
  });
  context.openPage('cart');
  assert.equal(market.classList.contains('active'), true);
  assert.equal(sections.find(section => section.id === 'cart').classList.contains('active'), false);
  assert.equal(marketLoads, 1);
});

test('market keeps real merchant checkout, wish and interest controls without test orders', () => {
  const elements = { marketProducts: { innerHTML: '' }, marketSearch: { value: '' } };
  const context = sandbox(['escapeHtml', 'validMerchantUrl', 'wishMerchantPurchaseMarkup',
    'normalizeMarketSearchText', 'renderMarketProducts'], {
    document: { getElementById: id => elements[id] }, renderWishMarketLinkStatus() {},
    wishMarketLinkTarget: null, wishInterestProducts: new Set(),
    marketProducts: [
      { id: 'ready', name: 'منتج منشور', description: '', price: 150,
        purchase_url: 'https://merchant.example/products/ready' },
      { id: 'missing', name: 'منتج بلا رابط', description: '', price: 20, purchase_url: '' }
    ]
  });
  context.renderMarketProducts();
  const markup = elements.marketProducts.innerHTML;
  assert.match(markup, /https:\/\/merchant\.example\/products\/ready/);
  assert.match(markup, /أكمل الشراء في موقع التاجر/);
  assert.match(markup, /لم يضف التاجر رابط شراء صالحًا/);
  assert.match(markup, /أبيها/);
  assert.match(markup, /حفظ اهتمامي بالمنتج/);
  assert.doesNotMatch(markup, /أعلمني|سلة الاختبار|createWishDemoOrder|addWishDemoCartItem/);
  elements.marketSearch.value = 'بلا رابط';
  context.renderMarketProducts();
  assert.doesNotMatch(elements.marketProducts.innerHTML, /data-product-id="ready"/);
  assert.match(elements.marketProducts.innerHTML, /data-product-id="missing"/);
  assert.equal(context.validMerchantUrl('http://merchant.example/item'), false);
  assert.equal(context.validMerchantUrl('javascript:alert(1)'), false);
});

test('saved product interest still adds and removes only the requested interest', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const calls = [];
  const button = { disabled: false, isConnected: true };
  const context = sandbox(['toggleWishInterest'], {
    wishInterestUid: 'shopper', wishInterestProducts: new Set(), showToast() {},
    window: { alert(message) { throw new Error(message); } }, loadWishInterestMine: async () => {},
    wishAuthClient: { async rpc(name, args) { calls.push({ name, ...args }); return { data: args.p_interested }; } }
  });
  await context.toggleWishInterest(id, button);
  assert.equal(context.wishInterestProducts.has(id), true);
  assert.equal(button.disabled, false);
  await context.toggleWishInterest(id, button);
  assert.equal(context.wishInterestProducts.has(id), false);
  assert.deepEqual(calls.map(call => [call.name, call.p_product_id, call.p_interested]),
    [['wish_interest_set', id, true], ['wish_interest_set', id, false]]);
});

test('a published video opens the real product and wish controls without demo attribution', async () => {
  const product = { id: '11111111-1111-4111-8111-111111111111', name: 'منتج منشور',
    kind: 'own', is_published: true, price: 150, purchase_url: 'https://merchant.example/item' };
  const post = { id: '22222222-2222-4222-8222-222222222222', cloud: true,
    product: product.name, product_id: product.id, productAvailable: true };
  const elements = Object.fromEntries(['modalTitle', 'modalDesc', 'modalOptions', 'modal'].map(id =>
    [id, { textContent: '', innerHTML: '', classList: classes(), querySelector() { return null; } }]));
  const query = { select() { return this; }, eq() { return this; },
    async maybeSingle() { return { data: product }; } };
  const context = sandbox(['openWish', 'wishVideoUuid', 'wishAvailableProductRow', 'escapeHtml',
    'validMerchantUrl', 'wishMerchantPurchaseMarkup'], {
    URLSearchParams, posts: [post], wishesOwnerUid: 'shopper',
    window: { location: { search: '' } },
    document: { getElementById: id => elements[id] },
    wishListStorageKey: uid => 'wishes:' + uid,
    showToast(message) { throw new Error(message); },
    wishAuthClient: { from() { return query; }, rpc() { throw new Error('Demo attribution called'); } }
  });
  await context.openWish(post.id);
  assert.equal(elements.modal.classList.contains('show'), true);
  assert.match(elements.modalOptions.innerHTML, /أتمناها/);
  assert.match(elements.modalOptions.innerHTML, /ناوي أشتريها/);
  assert.match(elements.modalOptions.innerHTML, /https:\/\/merchant\.example\/item/);
  assert.doesNotMatch(elements.modalOptions.innerHTML, /data-demo-cart-product|سلة الاختبار/);
});

test('supplier samples remain unavailable even when their mode is requested directly', () => {
  const elements = Object.fromEntries(['sellerModeOwn', 'sellerModeSupplier',
    'sellerOwnFields', 'sellerSupplierFields', 'sellerMessage'].map(id =>
    [id, { classList: classes(), style: {}, hidden: true, textContent: '' }]));
  const context = sandbox(['setSellerMode'], {
    sellerMode: 'supplier', document: { getElementById: id => elements[id] }
  });
  context.setSellerMode('supplier');
  assert.equal(context.sellerMode, 'own');
  assert.equal(elements.sellerOwnFields.hidden, false);
  assert.equal(elements.sellerSupplierFields.hidden, true);
});

test('test surfaces are hidden and inert in the initial HTML as well', () => {
  for (const id of ['cart', 'wishDemoCartLinkCard', 'wishDemoOrdersCard',
    'wishDemoSalesCard', 'wishCalculatorCard', 'wishFutureCommissionPlan',
    'sellerModeSupplier', 'sellerSupplierFields']) {
    const tag = html.match(new RegExp('<[^>]+\\bid="' + id + '"[^>]*>'))?.[0];
    assert.ok(tag, id);
    assert.match(tag, /\bdata-wish-internal-test\b/);
    assert.match(tag, /\bhidden\b/);
    assert.match(tag, /\binert\b/);
  }
  assert.doesNotMatch(html, /<div class="badge">نموذج تجريبي<\/div>/);
});

test('registration offers user, creator and marketer account types', () => {
  assert.match(html, /id="wishSignupCreator"/);
  assert.match(html, /id="wishSignupMarketer"/);
  assert.match(html, /المستخدم العادي مشمول تلقائيًا/);
  assert.match(source, /account_types:wishSelectedAccountTypes\('wishSignup'\)/);
  assert.match(source, /function wishSelectedAccountTypes\(prefix\)/);
});

test('signed-in users can update creator and marketer account types in one account', () => {
  assert.match(html, /id="wishProfileCreator"/);
  assert.match(html, /id="wishProfileMarketer"/);
  assert.match(source, /async function saveWishAccountTypes\(\)/);
  assert.match(source, /auth\.updateUser\(\{data:\{\.\.\.metadata,account_types:roles\}\}\)/);
  assert.match(source, /auth\.getUser\(\)/);
  assert.match(source, /لم يؤكد النظام حفظ أنواع الحساب المطلوبة/);
});
