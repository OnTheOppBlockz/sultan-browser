// Which small windows count as signing in or paying, and which only look like it. Run: node test/pay-windows.js
const fs = require('fs'), assert = require('assert'), s = fs.readFileSync(require('path').join(__dirname, '..', 'main.js'), 'utf8');
const i=s.indexOf('const SIGNIN_HOSTS'),j=s.indexOf('const signInWins');
const f=new Function('siteKind','isPopupAd',s.slice(i,j)+';return isSignIn')(()=>null,()=>false);
for(const [u,w] of [['https://www.paypal.com/smart/checkout',1],['https://pay.klarna.com/eu/x',1],['https://checkout.stripe.com/c/pay',1],['https://pay.google.com/gp/p/ui/pay',1],['https://payments.amazon.de/checkout',1],['https://notpaypal.com/x',0],['https://paypal.com.evil.net/',0],['https://klarna.com.ads.io/',0],['http://www.paypal.com/',0],['https://ads.example.com/pay',0],['https://pay.google.evil.com/',0],['https://pay.google.ev.com/',0],['https://accounts.google.com/o/oauth2',1]]) assert.equal(f(u), !!w, u);
console.log('PASS  payment and sign-in windows');
