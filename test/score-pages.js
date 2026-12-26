'use strict';
// Synthetic visits. The scoreboard only matches URLs in memory. It never visits these services.
// Each row has an initiating page, resources the page needs, then advertising or analytics.
const pages = [
  ['accounts.example.org/login', 'script accounts.google.com/gsi/client?hl=fr|sub_frame appleid.apple.com/auth/authorize|xhr login.microsoftonline.com/common/oauth2/v2.0/token|script cdn.auth0.com/js/auth0/9.28/auth0.min.js',
    'script www.googletagmanager.com/gtm.js?id=GTM-DEMO|xhr www.google-analytics.com/g/collect?v=2&en=login'],
  ['basket.example.de/kasse', 'script js.stripe.com/v3/?locale=de|sub_frame hooks.stripe.com/three_d_secure_2/hosted|script www.paypal.com/sdk/js?currency=EUR|image www.paypalobjects.com/webstatic/icon/pp258.png',
    'image www.facebook.com/tr/?id=12&ev=Purchase|script static.ads-twitter.com/uwt.js?shop=1'],
  ['musee.example.fr/plan', 'image tile.openstreetmap.org/12/2074/1409.png|xhr api.mapbox.com/styles/v1/mapbox/streets-v12|script maps.googleapis.com/maps/api/js?libraries=places|stylesheet unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    'script cdn.matomo.cloud/example.org/matomo.js|xhr bat.bing.com/action/0?ti=1'],
  ['video.example.es/directo', 'sub_frame player.vimeo.com/video/1234|script www.youtube.com/iframe_api|xhr media.example.es/live/main.m3u8|image i.ytimg.com/vi/1234/maxresdefault.jpg',
    'script ima3vpaid.appspot.com/ima3vpaid.js|script pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=demo'],
  ['tickets.example.it/verifica', 'script js.hcaptcha.com/1/api.js|script challenges.cloudflare.com/turnstile/v0/api.js?render=explicit|sub_frame www.google.com/recaptcha/api2/anchor?hl=it|script www.gstatic.com/recaptcha/releases/demo/recaptcha__it.js',
    'script connect.facebook.net/it_IT/fbevents.js|script www.clarity.ms/tag/tickets'],
  ['store.example.nl/product', 'script cdn.shopify.com/shopifycloud/shopify/assets/storefront.js|image cdn.shopify.com/s/files/1/products/bag.jpg|xhr store.example.nl/cart.js|stylesheet store.example.nl/theme.css',
    'script static.klaviyo.com/onsite/js/klaviyo.js?company_id=demo|script static.criteo.net/js/ld/ld.js'],
  ['nieuws.example.nl/binnenland', 'image images.example.nl/nationaal.webp|script cdn.example.nl/article.js|xhr nieuws.example.nl/api/reacties|stylesheet fonts.googleapis.com/css2?family=Roboto',
    'script cdn.taboola.com/libtrc/nieuws/loader.js|script securepubads.g.doubleclick.net/tag/js/gpt.js?hl=nl'],
  ['noticias.example.br/mundo', 'image noticias.example.br/foto.jpg|script static.example.br/share.js|xhr noticias.example.br/busca?q=brasil|stylesheet noticias.example.br/jornal.css',
    'script widgets.outbrain.com/outbrain.js?lang=pt|xhr ad.doubleclick.net/ddm/activity/src=123'],
  ['akhbar.example.org/ar', 'stylesheet akhbar.example.org/rtl.css|image akhbar.example.org/sport.png|script static.example.org/arabic.js|sub_frame www.youtube-nocookie.com/embed/1234',
    'script www.googletagmanager.com/gtag/js?id=G-NEWS|image sb.scorecardresearch.com/b?c1=2'],
  ['news.example.jp/tokyo', 'script cdn.example.jp/weather.js|image news.example.jp/header.png|xhr news.example.jp/api/latest|stylesheet news.example.jp/layout.css',
    'script analytics.tiktok.com/i18n/pixel/events.js?sdkid=1|script www.google-analytics.com/ga.js'],
  ['haber.example.tr/spor', 'script haber.example.tr/son.js|xhr haber.example.tr/api/skor|image static.example.tr/kupa.jpg|stylesheet static.example.tr/sport.css',
    'script mc.yandex.ru/metrika/watch.js|xhr www.google-analytics.com/collect?v=1&t=pageview'],
  ['shop.example.in/checkout', 'script checkout.razorpay.com/v1/checkout.js|script pay.google.com/gp/p/js/pay.js|sub_frame bank.example.in/3ds/challenge|xhr shop.example.in/orders/confirm',
    'script snap.licdn.com/li.lms-analytics/insight.min.js?shop=2|script static.hotjar.com/c/hotjar-123.js?sv=7'],
];
module.exports = pages.map(([source, needed, ads]) => {
  const group = (s) => s.split('|').map((line) => {
    const [type, address] = line.split(' ');
    return { type, url: 'https://' + address, sourceUrl: 'https://' + source };
  });
  return { needed: group(needed), ads: group(ads) };
});
