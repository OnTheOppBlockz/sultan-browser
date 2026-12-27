'use strict';
// Offline allow/deny regression fixture, not a live site probe or an allowlist.
// The small artificial list exercises source and resource type constraints,
// explicit exceptions, and the same clean() used by list refresh.
const assert = require('node:assert/strict');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const { clean } = require('../filter-lists');
const essential = [
  ["payment", "script", "https://merchant.example/checkout", "https://js.stripe.com/v3/"],
  ["payment", "xmlhttprequest", "https://merchant.example/checkout", "https://api.stripe.com/v1/payment_methods"],
  ["payment", "sub_frame", "https://merchant.example/checkout", "https://checkout.stripe.com/c/pay/cs_test_example"],
  ["payment", "script", "https://merchant.example/checkout", "https://www.paypal.com/sdk/js?client-id=test&currency=EUR"],
  ["payment", "sub_frame", "https://merchant.example/checkout", "https://www.paypal.com/checkoutnow?token=TEST"],
  ["payment", "script", "https://merchant.example/checkout", "https://pay.google.com/gp/p/js/pay.js"],
  ["payment", "sub_frame", "https://merchant.example/checkout", "https://pay.google.com/gp/p/ui/pay"],
  ["payment", "script", "https://merchant.example/checkout", "https://applepay.cdn-apple.com/jsapi/v1/apple-pay-sdk.js"],
  ["payment", "script", "https://merchant.example/checkout", "https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/5.56.0/adyen.js"],
  ["payment", "script", "https://merchant.example/checkout", "https://js.braintreegateway.com/web/3.100.0/js/client.min.js"],
  ["signin", "main_frame", "https://account.example/login", "https://accounts.google.com/o/oauth2/v2/auth?client_id=example"],
  ["signin", "script", "https://account.example/login", "https://accounts.google.com/gsi/client"],
  ["signin", "sub_frame", "https://account.example/login", "https://accounts.google.com/gsi/iframe/select?client_id=example"],
  ["signin", "main_frame", "https://account.example/login", "https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=example"],
  ["signin", "main_frame", "https://account.example/login", "https://github.com/login/oauth/authorize?client_id=example"],
  ["signin", "main_frame", "https://account.example/login", "https://appleid.apple.com/auth/authorize?client_id=example"],
  ["signin", "sub_frame", "https://account.example/login", "https://appleid.apple.com/auth/signin"],
  ["signin", "main_frame", "https://account.example/login", "https://login.live.com/oauth20_authorize.srf?client_id=example"],
  ["signin", "script", "https://account.example/login", "https://cdn.auth0.com/js/auth0-spa-js/2.1/auth0-spa-js.production.js"],
  ["signin", "xmlhttprequest", "https://account.example/login", "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=example"],
  ["maps", "script", "https://maps.example.org/page/0", "https://maps.googleapis.com/maps/api/js?key=example"],
  ["maps", "sub_frame", "https://maps.example.org/page/1", "https://www.google.com/maps/embed?pb=example"],
  ["maps", "image", "https://maps.example.org/page/2", "https://tile.openstreetmap.org/14/8579/5501.png"],
  ["maps", "xmlhttprequest", "https://maps.example.org/page/3", "https://nominatim.openstreetmap.org/search?q=Berlin&format=json"],
  ["maps", "script", "https://maps.example.org/page/4", "https://api.mapbox.com/mapbox-gl-js/v3.0.0/mapbox-gl.js"],
  ["maps", "image", "https://maps.example.org/page/5", "https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/0/0/0"],
  ["maps", "script", "https://maps.example.org/page/6", "https://js.arcgis.com/4.29/"],
  ["maps", "image", "https://maps.example.org/page/7", "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/1/1/1"],
  ["maps", "script", "https://maps.example.org/page/8", "https://js.api.here.com/v3/3.1/mapsjs-core.js"],
  ["video", "sub_frame", "https://video.example.org/page/0", "https://www.youtube.com/embed/example1234"],
  ["video", "script", "https://video.example.org/page/1", "https://www.youtube.com/iframe_api"],
  ["video", "image", "https://video.example.org/page/2", "https://i.ytimg.com/vi/example1234/hqdefault.jpg"],
  ["video", "sub_frame", "https://video.example.org/page/3", "https://player.vimeo.com/video/123456789"],
  ["video", "script", "https://video.example.org/page/4", "https://player.vimeo.com/api/player.js"],
  ["video", "media", "https://video.example.org/page/5", "https://video.example.org/stream/manifest.m3u8"],
  ["video", "script", "https://video.example.org/page/6", "https://cdn.jsdelivr.net/npm/hls.js@1.5.0/dist/hls.min.js"],
  ["video", "script", "https://video.example.org/page/7", "https://vjs.zencdn.net/8.10.0/video.min.js"],
  ["video", "sub_frame", "https://video.example.org/page/8", "https://www.youtube-nocookie.com/embed/example1234"],
  ["captcha", "script", "https://captcha.example.org/page/0", "https://www.google.com/recaptcha/api.js"],
  ["captcha", "sub_frame", "https://captcha.example.org/page/1", "https://www.google.com/recaptcha/api2/anchor?k=example"],
  ["captcha", "script", "https://captcha.example.org/page/2", "https://www.gstatic.com/recaptcha/releases/example/recaptcha__en.js"],
  ["captcha", "script", "https://captcha.example.org/page/3", "https://challenges.cloudflare.com/turnstile/v0/api.js"],
  ["captcha", "sub_frame", "https://captcha.example.org/page/4", "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile/if/ov2/av0/example"],
  ["captcha", "script", "https://captcha.example.org/page/5", "https://js.hcaptcha.com/1/api.js"],
  ["captcha", "sub_frame", "https://captcha.example.org/page/6", "https://newassets.hcaptcha.com/captcha/v1/example/static/hcaptcha.html"],
  ["captcha", "xmlhttprequest", "https://captcha.example.org/page/7", "https://api.hcaptcha.com/checksiteconfig?v=example"],
  ["captcha", "script", "https://captcha.example.org/page/8", "https://www.recaptcha.net/recaptcha/api.js"],
  ["chat", "script", "https://chat.example.org/page/0", "https://widget.intercom.io/widget/example"],
  ["chat", "script", "https://chat.example.org/page/1", "https://js.intercomcdn.com/shim.latest.js"],
  ["chat", "xmlhttprequest", "https://chat.example.org/page/2", "https://api-iam.intercom.io/messenger/web/ping"],
  ["chat", "script", "https://chat.example.org/page/3", "https://static.zdassets.com/ekr/snippet.js?key=example"],
  ["chat", "script", "https://chat.example.org/page/4", "https://client.crisp.chat/l.js"],
  ["chat", "script", "https://chat.example.org/page/5", "https://embed.tawk.to/example/default"],
  ["chat", "script", "https://chat.example.org/page/6", "https://code.tidio.co/example.js"],
  ["chat", "sub_frame", "https://chat.example.org/page/7", "https://web.whatsapp.com/"],
  ["chat", "websocket", "https://chat.example.org/page/8", "wss://gateway.discord.gg/?v=10&encoding=json"],
  ["checkout", "main_frame", "https://shop.example/cart", "https://shop.example/checkout"],
  ["checkout", "xmlhttprequest", "https://shop.example/cart", "https://shop.example/cart.js"],
  ["checkout", "script", "https://shop.example/cart", "https://cdn.shopify.com/shopifycloud/checkout-web/assets/checkout.js"],
  ["checkout", "image", "https://shop.example/cart", "https://cdn.shopify.com/s/files/1/0000/products/example.jpg"],
  ["checkout", "main_frame", "https://shop.example/cart", "https://shop.app/checkout"],
  ["checkout", "sub_frame", "https://shop.example/cart", "https://checkout.shopify.com/123456/checkouts/example"],
  ["checkout", "script", "https://shop.example/cart", "https://www.amazon.com/checkout/pipeline"],
  ["checkout", "main_frame", "https://shop.example/cart", "https://www.ebay.com/checkout"],
  ["checkout", "xmlhttprequest", "https://shop.example/cart", "https://www.etsy.com/api/v3/ajax/bespoke/member/cart"],
  ["fonts", "stylesheet", "https://fonts.example.org/page/0", "https://fonts.googleapis.com/css2?family=Roboto&display=swap"],
  ["fonts", "font", "https://fonts.example.org/page/1", "https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2"],
  ["fonts", "stylesheet", "https://fonts.example.org/page/2", "https://use.typekit.net/example.css"],
  ["fonts", "font", "https://fonts.example.org/page/3", "https://use.typekit.net/af/example.woff2"],
  ["fonts", "stylesheet", "https://fonts.example.org/page/4", "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"],
  ["fonts", "font", "https://fonts.example.org/page/5", "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/webfonts/fa-solid-900.woff2"],
  ["fonts", "font", "https://fonts.example.org/page/6", "https://cdn.jsdelivr.net/npm/@fontsource/inter@5.0.0/files/inter-latin-400-normal.woff2"],
  ["fonts", "font", "https://fonts.example.org/page/7", "https://static.example.org/fonts/accessible-text.woff2"],
  ["fonts", "stylesheet", "https://fonts.example.org/page/8", "https://fonts.bunny.net/css?family=inter:400"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.chase.com/"],
  ["bank", "main_frame", "https://directory.example/links", "https://secure.bankofamerica.com/login/sign-in/signOnV2Screen.go"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.wellsfargo.com/"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.capitalone.com/"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.hsbc.co.uk/"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.deutsche-bank.de/pk.html"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.sparkasse.de/"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.commerzbank.de/"],
  ["bank", "main_frame", "https://directory.example/links", "https://www.postbank.de/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.gov.uk/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.irs.gov/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.ssa.gov/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.usa.gov/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.bundesregierung.de/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.arbeitsagentur.de/"],
  ["government", "main_frame", "https://directory.example/links", "https://www.elster.de/eportal/start"],
  ["government", "main_frame", "https://directory.example/links", "https://www.service-public.fr/"],
  ["government", "main_frame", "https://directory.example/links", "https://europa.eu/"],
  ["cdn", "script", "https://cdn.example.org/page/0", "https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js"],
  ["cdn", "script", "https://cdn.example.org/page/1", "https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js"],
  ["cdn", "script", "https://cdn.example.org/page/2", "https://ajax.googleapis.com/ajax/libs/jquery/3.7.1/jquery.min.js"],
  ["cdn", "script", "https://cdn.example.org/page/3", "https://unpkg.com/vue@3.4.0/dist/vue.global.prod.js"],
  ["cdn", "image", "https://cdn.example.org/page/4", "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=320"],
  ["cdn", "stylesheet", "https://cdn.example.org/page/5", "https://stackpath.bootstrapcdn.com/bootstrap/4.5.2/css/bootstrap.min.css"],
  ["cdn", "script", "https://cdn.example.org/page/6", "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"],
  ["cdn", "script", "https://cdn.example.org/page/7", "https://esm.sh/preact@10.19.6"],
];
const list = [
  '||js.stripe.com^$script,domain=merchant.example',
  '@@||js.stripe.com/v3/|$script,domain=merchant.example',
  '||accounts.google.com/gsi/*$script,domain=account.example',
  '@@||accounts.google.com/gsi/client|$script,domain=account.example',
  '||challenges.cloudflare.com^$script,domain=captcha.example.org',
  '@@||challenges.cloudflare.com/turnstile/v0/api.js|$script,domain=captcha.example.org',
  '||ads.example^',
  '||tracking.example^$third-party',
  '||shop.example^$header=x-test-only',
  '||video.example.org^$image',
];
const engine = FiltersEngine.parse(clean(list.join('\n')), { loadNetworkFilters: true, loadExtendedSelectors: true, loadCosmeticFilters: true });
const match = (type, sourceUrl, url) => engine.match(Request.fromRawDetails({type,sourceUrl,url}));
assert.equal(essential.length, 100);
assert.equal(new Set(essential.map(([,type,source,url]) => [type,source,url].join(' '))).size, 100);
for (const [group,type,source,url] of essential) {
  const request = Request.fromRawDetails({ type, sourceUrl: source, url });
  assert(request.isSupported, group + ': ' + url);
  const r = engine.match(request);
  assert(!r.match && !r.redirect, group + ': ' + url);
}
const doBlock = [
  ['script','https://merchant.example/checkout','https://js.stripe.com/v3/other.js'],
  ['script','https://account.example/login','https://accounts.google.com/gsi/other.js'],
  ['script','https://captcha.example.org/page/0','https://challenges.cloudflare.com/other.js'],
  ['image','https://shop.example/cart','https://ads.example/banner.png'],
  ['xmlhttprequest','https://shop.example/cart','https://tracking.example/collect'],
  ['image','https://video.example.org/page/5','https://video.example.org/ad.png'],
];
for (const args of doBlock) assert(match(...args).match, args[2]);
assert(!match('script','https://unrelated.example/','https://js.stripe.com/v3/other.js').match);
assert(!match('xmlhttprequest','https://tracking.example/','https://tracking.example/collect').match);
// Ensure the three scoped allows actually need the exception in this model.
const without = FiltersEngine.parse(clean(list.filter(x=>!x.startsWith('@@')).join('\n')));
for (const row of essential.filter(([, , ,u])=>['https://js.stripe.com/v3/','https://accounts.google.com/gsi/client','https://challenges.cloudflare.com/turnstile/v0/api.js'].includes(u))) {
  const [,type,sourceUrl,url] = row;
  assert(without.match(Request.fromRawDetails({type,sourceUrl,url})).match, url);
}
console.log('PASS 100 essential address cases; 6 blocking, 2 scope/type and 3 exception negative controls');
