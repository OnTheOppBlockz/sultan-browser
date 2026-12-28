// Asks the real DNS providers through the browser engine (Quad9 needs HTTP/2, which Node's fetch lacks).
// electron test/dns-live.cjs
const { app, net, session } = require('electron');
const dns = require('../dns-lookup');
app.whenReady().then(async () => {
  let failed = false;
  for (const id of ['cloudflare', 'quad9', 'system']) {
    try {
      app.configureHostResolver(dns.resolver(id));
      await session.defaultSession.clearHostResolverCache();
      const ip = (await session.defaultSession.resolveHost('example.com')).endpoints.length;
      const alias = await dns.lookup(id, 'www.github.com', (...a) => net.fetch(...a));
      const none = await dns.lookup(id, 'github.com', (...a) => net.fetch(...a));
      const good = ip > 0 && alias.includes('github.com') && !none.length;
      console.log((good ? 'PASS' : 'FAIL') + '  ' + id, ip, alias, none);
      failed ||= !good;
    } catch (e) { console.log('FAIL  ' + id, require('./error-detail').errorDetail(e)); failed = true; }
  }
  app.exit(failed ? 1 : 0);
});
