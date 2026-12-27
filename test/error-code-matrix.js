// Upstream Chromium 156.0.8078.109, net/base/net_error_list.h, blob
// fa9cf124d038b3191eee1587c00e3dca820e104a (Electron 45.5.0).
// The table includes internal codes and CERT_END sentinel; they should still
// render a safe fallback if passed to the renderer. Names and values are
// Chromium metadata; expectations are Sultan's existing localized messages.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const src = fs.readFileSync(process.env.ERROR_SOURCE || path.join(__dirname, '../error.js'), 'utf8');
const table = [
  [-1, 'IO_PENDING', 'generic'],
  [-2, 'FAILED', 'generic'],
  [-3, 'ABORTED', 'generic'],
  [-4, 'INVALID_ARGUMENT', 'generic'],
  [-5, 'INVALID_HANDLE', 'generic'],
  [-6, 'FILE_NOT_FOUND', 'generic'],
  [-7, 'TIMED_OUT', 'timeout'],
  [-8, 'FILE_TOO_BIG', 'generic'],
  [-9, 'UNEXPECTED', 'generic'],
  [-10, 'ACCESS_DENIED', 'generic'],
  [-11, 'NOT_IMPLEMENTED', 'generic'],
  [-12, 'INSUFFICIENT_RESOURCES', 'generic'],
  [-13, 'OUT_OF_MEMORY', 'generic'],
  [-14, 'UPLOAD_FILE_CHANGED', 'generic'],
  [-15, 'SOCKET_NOT_CONNECTED', 'generic'],
  [-16, 'FILE_EXISTS', 'generic'],
  [-17, 'FILE_PATH_TOO_LONG', 'generic'],
  [-18, 'FILE_NO_SPACE', 'generic'],
  [-19, 'FILE_VIRUS_INFECTED', 'generic'],
  [-20, 'BLOCKED_BY_CLIENT', 'blocked'],
  [-21, 'NETWORK_CHANGED', 'generic'],
  [-22, 'BLOCKED_BY_ADMINISTRATOR', 'blocked'],
  [-23, 'SOCKET_IS_CONNECTED', 'generic'],
  [-25, 'UPLOAD_STREAM_REWIND_NOT_SUPPORTED', 'generic'],
  [-26, 'CONTEXT_SHUT_DOWN', 'generic'],
  [-27, 'BLOCKED_BY_RESPONSE', 'blocked'],
  [-29, 'CLEARTEXT_NOT_PERMITTED', 'blocked'],
  [-30, 'BLOCKED_BY_CSP', 'blocked'],
  [-32, 'BLOCKED_BY_ORB', 'blocked'],
  [-33, 'NETWORK_ACCESS_REVOKED', 'blocked'],
  [-34, 'BLOCKED_BY_FINGERPRINTING_PROTECTION', 'blocked'],
  [-35, 'BLOCKED_IN_INCOGNITO_BY_ADMINISTRATOR', 'blocked'],
  [-36, 'LOCAL_NETWORK_PERMISSION_MISSING', 'blocked'],
  [-37, 'STRICT_ECH_REQUIRED', 'generic'],
  [-100, 'CONNECTION_CLOSED', 'closed'],
  [-101, 'CONNECTION_RESET', 'reset'],
  [-102, 'CONNECTION_REFUSED', 'refused'],
  [-103, 'CONNECTION_ABORTED', 'generic'],
  [-104, 'CONNECTION_FAILED', 'generic'],
  [-105, 'NAME_NOT_RESOLVED', 'dns'],
  [-106, 'INTERNET_DISCONNECTED', 'offline'],
  [-107, 'SSL_PROTOCOL_ERROR', 'generic'],
  [-108, 'ADDRESS_INVALID', 'generic'],
  [-109, 'ADDRESS_UNREACHABLE', 'unreachable'],
  [-110, 'SSL_CLIENT_AUTH_CERT_NEEDED', 'generic'],
  [-111, 'TUNNEL_CONNECTION_FAILED', 'generic'],
  [-113, 'SSL_VERSION_OR_CIPHER_MISMATCH', 'generic'],
  [-114, 'SSL_RENEGOTIATION_REQUESTED', 'generic'],
  [-115, 'PROXY_AUTH_UNSUPPORTED', 'generic'],
  [-117, 'BAD_SSL_CLIENT_AUTH_CERT', 'generic'],
  [-118, 'CONNECTION_TIMED_OUT', 'siteTimeout'],
  [-119, 'HOST_RESOLVER_QUEUE_TOO_LARGE', 'generic'],
  [-120, 'SOCKS_CONNECTION_FAILED', 'generic'],
  [-121, 'SOCKS_CONNECTION_HOST_UNREACHABLE', 'generic'],
  [-122, 'ALPN_NEGOTIATION_FAILED', 'generic'],
  [-123, 'SSL_NO_RENEGOTIATION', 'generic'],
  [-124, 'WINSOCK_UNEXPECTED_WRITTEN_BYTES', 'generic'],
  [-125, 'SSL_DECOMPRESSION_FAILURE_ALERT', 'generic'],
  [-126, 'SSL_BAD_RECORD_MAC_ALERT', 'generic'],
  [-127, 'PROXY_AUTH_REQUESTED', 'generic'],
  [-130, 'PROXY_CONNECTION_FAILED', 'generic'],
  [-131, 'MANDATORY_PROXY_CONFIGURATION_FAILED', 'generic'],
  [-133, 'PRECONNECT_MAX_SOCKET_LIMIT', 'generic'],
  [-134, 'SSL_CLIENT_AUTH_PRIVATE_KEY_ACCESS_DENIED', 'generic'],
  [-135, 'SSL_CLIENT_AUTH_CERT_NO_PRIVATE_KEY', 'generic'],
  [-136, 'PROXY_CERTIFICATE_INVALID', 'generic'],
  [-137, 'NAME_RESOLUTION_FAILED', 'dns'],
  [-138, 'NETWORK_ACCESS_DENIED', 'blocked'],
  [-139, 'TEMPORARILY_THROTTLED', 'generic'],
  [-141, 'SSL_CLIENT_AUTH_SIGNATURE_FAILED', 'generic'],
  [-142, 'MSG_TOO_BIG', 'generic'],
  [-145, 'WS_PROTOCOL_ERROR', 'generic'],
  [-147, 'ADDRESS_IN_USE', 'generic'],
  [-150, 'SSL_PINNED_KEY_NOT_IN_CERT_CHAIN', 'generic'],
  [-151, 'CLIENT_AUTH_CERT_TYPE_UNSUPPORTED', 'generic'],
  [-153, 'SSL_DECRYPT_ERROR_ALERT', 'generic'],
  [-154, 'WS_THROTTLE_QUEUE_TOO_LARGE', 'generic'],
  [-156, 'SSL_SERVER_CERT_CHANGED', 'generic'],
  [-159, 'SSL_UNRECOGNIZED_NAME_ALERT', 'generic'],
  [-160, 'SOCKET_SET_RECEIVE_BUFFER_SIZE_ERROR', 'generic'],
  [-161, 'SOCKET_SET_SEND_BUFFER_SIZE_ERROR', 'generic'],
  [-162, 'SOCKET_RECEIVE_BUFFER_SIZE_UNCHANGEABLE', 'generic'],
  [-163, 'SOCKET_SEND_BUFFER_SIZE_UNCHANGEABLE', 'generic'],
  [-164, 'SSL_CLIENT_AUTH_CERT_BAD_FORMAT', 'generic'],
  [-166, 'ICANN_NAME_COLLISION', 'generic'],
  [-167, 'SSL_SERVER_CERT_BAD_FORMAT', 'generic'],
  [-168, 'CT_STH_PARSING_FAILED', 'generic'],
  [-169, 'CT_STH_INCOMPLETE', 'generic'],
  [-170, 'UNABLE_TO_REUSE_CONNECTION_FOR_PROXY_AUTH', 'generic'],
  [-171, 'CT_CONSISTENCY_PROOF_PARSING_FAILED', 'generic'],
  [-172, 'SSL_OBSOLETE_CIPHER', 'generic'],
  [-173, 'WS_UPGRADE', 'generic'],
  [-174, 'READ_IF_READY_NOT_IMPLEMENTED', 'generic'],
  [-176, 'NO_BUFFER_SPACE', 'generic'],
  [-177, 'SSL_CLIENT_AUTH_NO_COMMON_ALGORITHMS', 'generic'],
  [-178, 'EARLY_DATA_REJECTED', 'generic'],
  [-179, 'WRONG_VERSION_ON_EARLY_DATA', 'generic'],
  [-180, 'TLS13_DOWNGRADE_DETECTED', 'generic'],
  [-181, 'SSL_KEY_USAGE_INCOMPATIBLE', 'generic'],
  [-182, 'INVALID_ECH_CONFIG_LIST', 'generic'],
  [-183, 'ECH_NOT_NEGOTIATED', 'generic'],
  [-184, 'ECH_FALLBACK_CERTIFICATE_INVALID', 'generic'],
  [-186, 'PROXY_UNABLE_TO_CONNECT_TO_DESTINATION', 'generic'],
  [-187, 'PROXY_DELEGATE_CANCELED_CONNECT_REQUEST', 'generic'],
  [-188, 'PROXY_DELEGATE_CANCELED_CONNECT_RESPONSE', 'generic'],
  [-189, 'CONTROL_MSG_TOO_BIG', 'generic'],
  [-190, 'MULTICAST_NOT_ALLOWED', 'generic'],
  [-200, 'CERT_COMMON_NAME_INVALID', 'certName'],
  [-201, 'CERT_DATE_INVALID', 'certDate'],
  [-202, 'CERT_AUTHORITY_INVALID', 'certAuthority'],
  [-203, 'CERT_CONTAINS_ERRORS', 'certAuthority'],
  [-204, 'CERT_NO_REVOCATION_MECHANISM', 'certAuthority'],
  [-205, 'CERT_UNABLE_TO_CHECK_REVOCATION', 'certAuthority'],
  [-206, 'CERT_REVOKED', 'certAuthority'],
  [-207, 'CERT_INVALID', 'certAuthority'],
  [-208, 'CERT_WEAK_SIGNATURE_ALGORITHM', 'certAuthority'],
  [-210, 'CERT_NON_UNIQUE_NAME', 'certAuthority'],
  [-211, 'CERT_WEAK_KEY', 'certAuthority'],
  [-212, 'CERT_NAME_CONSTRAINT_VIOLATION', 'certAuthority'],
  [-213, 'CERT_VALIDITY_TOO_LONG', 'certAuthority'],
  [-214, 'CERTIFICATE_TRANSPARENCY_REQUIRED', 'certAuthority'],
  [-217, 'CERT_KNOWN_INTERCEPTION_BLOCKED', 'certAuthority'],
  [-219, 'CERT_SELF_SIGNED_LOCAL_NETWORK', 'certAuthority'],
  [-220, 'CERT_END', 'generic'],
  [-300, 'INVALID_URL', 'generic'],
  [-301, 'DISALLOWED_URL_SCHEME', 'generic'],
  [-302, 'UNKNOWN_URL_SCHEME', 'generic'],
  [-303, 'INVALID_REDIRECT', 'generic'],
  [-310, 'TOO_MANY_REDIRECTS', 'generic'],
  [-311, 'UNSAFE_REDIRECT', 'blocked'],
  [-312, 'UNSAFE_PORT', 'blocked'],
  [-320, 'INVALID_RESPONSE', 'generic'],
  [-321, 'INVALID_CHUNKED_ENCODING', 'generic'],
  [-322, 'METHOD_NOT_SUPPORTED', 'generic'],
  [-323, 'UNEXPECTED_PROXY_AUTH', 'generic'],
  [-324, 'EMPTY_RESPONSE', 'generic'],
  [-325, 'RESPONSE_HEADERS_TOO_BIG', 'generic'],
  [-327, 'PAC_SCRIPT_FAILED', 'generic'],
  [-328, 'REQUEST_RANGE_NOT_SATISFIABLE', 'generic'],
  [-329, 'MALFORMED_IDENTITY', 'generic'],
  [-330, 'CONTENT_DECODING_FAILED', 'generic'],
  [-331, 'NETWORK_IO_SUSPENDED', 'generic'],
  [-336, 'NO_SUPPORTED_PROXIES', 'generic'],
  [-337, 'HTTP2_PROTOCOL_ERROR', 'generic'],
  [-338, 'INVALID_AUTH_CREDENTIALS', 'generic'],
  [-339, 'UNSUPPORTED_AUTH_SCHEME', 'generic'],
  [-340, 'ENCODING_DETECTION_FAILED', 'generic'],
  [-341, 'MISSING_AUTH_CREDENTIALS', 'generic'],
  [-342, 'UNEXPECTED_SECURITY_LIBRARY_STATUS', 'generic'],
  [-343, 'MISCONFIGURED_AUTH_ENVIRONMENT', 'generic'],
  [-344, 'UNDOCUMENTED_SECURITY_LIBRARY_STATUS', 'generic'],
  [-345, 'RESPONSE_BODY_TOO_BIG_TO_DRAIN', 'generic'],
  [-346, 'RESPONSE_HEADERS_MULTIPLE_CONTENT_LENGTH', 'generic'],
  [-347, 'INCOMPLETE_HTTP2_HEADERS', 'generic'],
  [-348, 'PAC_NOT_IN_DHCP', 'generic'],
  [-349, 'RESPONSE_HEADERS_MULTIPLE_CONTENT_DISPOSITION', 'generic'],
  [-350, 'RESPONSE_HEADERS_MULTIPLE_LOCATION', 'generic'],
  [-351, 'HTTP2_SERVER_REFUSED_STREAM', 'generic'],
  [-352, 'HTTP2_PING_FAILED', 'generic'],
  [-354, 'CONTENT_LENGTH_MISMATCH', 'generic'],
  [-355, 'INCOMPLETE_CHUNKED_ENCODING', 'generic'],
  [-356, 'QUIC_PROTOCOL_ERROR', 'generic'],
  [-357, 'RESPONSE_HEADERS_TRUNCATED', 'generic'],
  [-358, 'QUIC_HANDSHAKE_FAILED', 'generic'],
  [-360, 'HTTP2_INADEQUATE_TRANSPORT_SECURITY', 'generic'],
  [-361, 'HTTP2_FLOW_CONTROL_ERROR', 'generic'],
  [-362, 'HTTP2_FRAME_SIZE_ERROR', 'generic'],
  [-363, 'HTTP2_COMPRESSION_ERROR', 'generic'],
  [-364, 'PROXY_AUTH_REQUESTED_WITH_NO_CONNECTION', 'generic'],
  [-365, 'HTTP_1_1_REQUIRED', 'generic'],
  [-366, 'PROXY_HTTP_1_1_REQUIRED', 'generic'],
  [-367, 'PAC_SCRIPT_TERMINATED', 'generic'],
  [-370, 'INVALID_HTTP_RESPONSE', 'generic'],
  [-371, 'CONTENT_DECODING_INIT_FAILED', 'generic'],
  [-372, 'HTTP2_RST_STREAM_NO_ERROR_RECEIVED', 'generic'],
  [-375, 'TOO_MANY_RETRIES', 'generic'],
  [-376, 'HTTP2_STREAM_CLOSED', 'generic'],
  [-379, 'HTTP_RESPONSE_CODE_FAILURE', 'generic'],
  [-380, 'QUIC_CERT_ROOT_NOT_KNOWN', 'generic'],
  [-381, 'QUIC_GOAWAY_REQUEST_CAN_BE_RETRIED', 'generic'],
  [-382, 'TOO_MANY_ACCEPT_CH_RESTARTS', 'generic'],
  [-383, 'INCONSISTENT_IP_ADDRESS_SPACE', 'generic'],
  [-384, 'CACHED_IP_ADDRESS_SPACE_BLOCKED_BY_LOCAL_NETWORK_ACCESS_POLICY', 'blocked'],
  [-385, 'BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS', 'blocked'],
  [-386, 'ZSTD_WINDOW_SIZE_TOO_BIG', 'generic'],
  [-387, 'DICTIONARY_LOAD_FAILED', 'generic'],
  [-388, 'UNEXPECTED_CONTENT_DICTIONARY_HEADER', 'generic'],
  [-400, 'CACHE_MISS', 'generic'],
  [-401, 'CACHE_READ_FAILURE', 'generic'],
  [-402, 'CACHE_WRITE_FAILURE', 'generic'],
  [-403, 'CACHE_OPERATION_NOT_SUPPORTED', 'generic'],
  [-404, 'CACHE_OPEN_FAILURE', 'generic'],
  [-405, 'CACHE_CREATE_FAILURE', 'generic'],
  [-406, 'CACHE_RACE', 'generic'],
  [-407, 'CACHE_CHECKSUM_READ_FAILURE', 'generic'],
  [-408, 'CACHE_CHECKSUM_MISMATCH', 'generic'],
  [-409, 'CACHE_LOCK_TIMEOUT', 'generic'],
  [-410, 'CACHE_AUTH_FAILURE_AFTER_READ', 'generic'],
  [-411, 'CACHE_ENTRY_NOT_SUITABLE', 'generic'],
  [-412, 'CACHE_DOOM_FAILURE', 'generic'],
  [-413, 'CACHE_OPEN_OR_CREATE_FAILURE', 'generic'],
  [-414, 'CACHE_COMPRESSION_FAILURE', 'generic'],
  [-501, 'INSECURE_RESPONSE', 'insecure'],
  [-502, 'NO_PRIVATE_KEY_FOR_CERT', 'generic'],
  [-503, 'ADD_USER_CERT_FAILED', 'generic'],
  [-504, 'INVALID_SIGNED_EXCHANGE', 'generic'],
  [-505, 'INVALID_WEB_BUNDLE', 'generic'],
  [-506, 'TRUST_TOKEN_OPERATION_FAILED', 'generic'],
  [-507, 'TRUST_TOKEN_OPERATION_SUCCESS_WITHOUT_SENDING_REQUEST', 'generic'],
  [-508, 'HTTPENGINE_PROVIDER_IN_USE', 'generic'],
  [-701, 'PKCS12_IMPORT_BAD_PASSWORD', 'generic'],
  [-702, 'PKCS12_IMPORT_FAILED', 'generic'],
  [-703, 'IMPORT_CA_CERT_NOT_CA', 'generic'],
  [-704, 'IMPORT_CERT_ALREADY_EXISTS', 'generic'],
  [-705, 'IMPORT_CA_CERT_FAILED', 'generic'],
  [-706, 'IMPORT_SERVER_CERT_FAILED', 'generic'],
  [-707, 'PKCS12_IMPORT_INVALID_MAC', 'generic'],
  [-708, 'PKCS12_IMPORT_INVALID_FILE', 'generic'],
  [-709, 'PKCS12_IMPORT_UNSUPPORTED', 'generic'],
  [-710, 'KEY_GENERATION_FAILED', 'generic'],
  [-712, 'PRIVATE_KEY_EXPORT_FAILED', 'generic'],
  [-713, 'SELF_SIGNED_CERT_GENERATION_FAILED', 'generic'],
  [-714, 'CERT_DATABASE_CHANGED', 'generic'],
  [-716, 'CERT_VERIFIER_CHANGED', 'generic'],
  [-800, 'DNS_MALFORMED_RESPONSE', 'generic'],
  [-801, 'DNS_SERVER_REQUIRES_TCP', 'generic'],
  [-803, 'DNS_TIMED_OUT', 'generic'],
  [-804, 'DNS_CACHE_MISS', 'generic'],
  [-805, 'DNS_SEARCH_EMPTY', 'generic'],
  [-806, 'DNS_SORT_ERROR', 'generic'],
  [-808, 'DNS_SECURE_RESOLVER_HOSTNAME_RESOLUTION_FAILED', 'generic'],
  [-809, 'DNS_NAME_HTTPS_ONLY', 'generic'],
  [-810, 'DNS_REQUEST_CANCELLED', 'generic'],
  [-811, 'DNS_NO_MATCHING_SUPPORTED_ALPN', 'generic'],
  [-814, 'DNS_SECURE_PROBE_RECORD_INVALID', 'generic'],
  [-815, 'DNS_CACHE_INVALIDATION_IN_PROGRESS', 'generic'],
  [-816, 'DNS_FORMAT_ERROR', 'generic'],
  [-817, 'DNS_SERVER_FAILURE', 'generic'],
  [-818, 'DNS_NOT_IMPLEMENTED', 'generic'],
  [-819, 'DNS_REFUSED', 'generic'],
  [-820, 'DNS_OTHER_FAILURE', 'generic'],
  [-821, 'DNS_DIRECT_ONLY', 'generic'],
  [-900, 'BLOB_INVALID_CONSTRUCTION_ARGUMENTS', 'generic'],
  [-901, 'BLOB_OUT_OF_MEMORY', 'generic'],
  [-902, 'BLOB_FILE_WRITE_FAILED', 'generic'],
  [-903, 'BLOB_SOURCE_DIED_IN_TRANSIT', 'generic'],
  [-904, 'BLOB_DEREFERENCED_WHILE_BUILDING', 'generic'],
  [-905, 'BLOB_REFERENCED_BLOB_BROKEN', 'generic'],
  [-906, 'BLOB_REFERENCED_FILE_UNAVAILABLE', 'generic'],
];
const detail = 'Something went wrong while loading the page.';
const expected = {
  generic: ['Can’t reach this page', detail],
  blocked: ['Blocked', detail],
  timeout: ['Connection timed out', detail],
  closed: ['Connection closed', 'The connection was closed unexpectedly.'],
  reset: ['Connection reset', 'The connection was reset while loading.'],
  refused: ['Connection refused', 'The site didn’t accept the connection.'],
  dns: ['Can’t find this site', 'The address couldn’t be found. Check the spelling, or your internet connection.'],
  offline: ['You’re offline', 'Your device isn’t connected to the internet.'],
  unreachable: ['Address unreachable', 'The site can’t be reached from your network.'],
  siteTimeout: ['Connection timed out', 'The site took too long to respond.'],
  certName: ['Connection isn’t private', 'The site’s security certificate doesn’t match its address, so it won’t be loaded.'],
  certDate: ['Connection isn’t private', 'Your device’s clock may be wrong, or the site’s certificate has a problem.'],
  certAuthority: ['Connection isn’t private', 'The site’s security certificate can’t be trusted, so Sultan won’t load it.'],
  insecure: ['Connection isn’t private', detail],
};
function render(code, target = 'https://example.test/', description = '') {
  const elements = {}, actions = [], calls = [];
  const node = () => ({
    textContent: '', hidden: false, classList: { add() {} }, listeners: {},
    addEventListener(name, fn) { this.listeners[name] = fn; },
    cloneNode() { return { ...node(), id: this.id, hidden: this.hidden, textContent: this.textContent }; },
    replaceWith(other) { elements[this.id] = other; actions[actions.indexOf(this)] = other; },
    before(other) { elements[other.id] = other; actions.splice(actions.indexOf(this), 0, other); },
    after(other) { elements[other.id] = other; actions.splice(actions.indexOf(this) + 1, 0, other); },
  });
  for (const id of ['title','detail','url','code','retry']) elements[id] = { ...node(), id };
  elements.retry.textContent = 'Try again'; actions.push(elements.retry);
  const document = { hidden: false, addEventListener() {}, documentElement: { toggleAttribute() {}, dataset: {}, style: { setProperty() {} } }, getElementById: id => elements[id], createElement: node };
  const window = { addEventListener() {}, matchMedia: () => ({ matches: true }), sultanPage: {
    cert: (...args) => { calls.push(['cert', ...args]); return false; },
    allowHttp: url => { calls.push(['http', url]); return false; },
  }};
  const location = { href: 'file:///error.html', search: '?' + new URLSearchParams({ c: code, u: target, d: description }) };
  vm.runInNewContext(src, { document, window, location, history: { length: 1 }, URLSearchParams });
  return { elements, actions, calls, location };
}
test('pinned table has 249 distinct codes', () => {
  assert.equal(table.length, 249);
  assert.equal(new Set(table.map(row => row[0])).size, table.length);
});
for (const [code, name, category] of table) test(name + ' ' + code, () => {
  const r = render(code);
  const { elements: e } = r;
  assert.deepEqual([e.title.textContent,e.detail.textContent], expected[category]);
  const withDiagnostic = render(code, 'https://example.test/', 'ERR_' + name);
  assert.deepEqual([withDiagnostic.elements.title.textContent, withDiagnostic.elements.detail.textContent], expected[category]);
  assert.equal(withDiagnostic.elements.code.textContent, 'ERR_' + name);
  assert.equal(e.code.textContent, String(code));
  assert.equal(e.retry.textContent, 'Try again');
  assert.equal(e.retry.hidden,false);
  assert.equal(e.back.textContent,'Go back');
  assert(!r.calls.some(c => c[0] === 'http' || c[2] === true), 'never approve a connection on load');
  e.retry.listeners.click();
  assert.equal(r.location.href,'https://example.test/');
  e.back.listeners.click();
  assert.equal(r.location.href,'about:blank');
});
test('unknown future code, original engine diagnostic, and non-web URL', () => {
  const r = render(-9999, 'file:///private', 'ERR_TEST');
  assert.deepEqual([r.elements.title.textContent,r.elements.detail.textContent], expected.generic);
  assert.equal(r.elements.code.textContent,'ERR_TEST');
  assert.equal(r.elements.retry.hidden,true);
  r.elements.back.listeners.click();
  assert.equal(r.location.href,'about:blank');
});
test('Sultan special policies keep existing explicit actions', () => {
  for (const code of [2001,2002,2003]) {
    const r = render(code);
    assert.deepEqual(r.actions.map(x => x.id), ['back','retry']);
    assert.equal(r.elements.retry.textContent,'Open anyway');
  }
  const r=render(3001,'http://example.test/');
  assert.deepEqual(r.actions.map(x => x.id),['back','retry']);
  r.elements.retry.listeners.click();
  assert.equal(r.location.href,'file:///error.html');
  assert.deepEqual(r.calls,[['http','http://example.test/']]);
});
