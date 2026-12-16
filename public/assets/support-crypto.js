/* SC117 — the three crypto addresses /support accepts.
   The only place in the source where they are written: the address text, the copy button and
   the QR code on the page are all rendered from this object by support.js, and the Worker's
   claim check (src/supporters/addresses.mjs) imports this same file.
   ASCII only, so the font subset (scripts/subset-font.py) never has to read this file. */
(function (root, factory) {
  'use strict';
  var addresses = factory();
  /* the global is always set, so the Worker can import this file for its side effect whatever
     the bundler makes of the module.exports line below */
  root.SC117_CRYPTO = addresses;
  if (typeof module === 'object' && module.exports) module.exports = addresses;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  return {
    evm: '0x73e82525dd6d9f2f74083234d1e20cdb0c722dac',
    solana: 'Ej7rzwt6KdZt5ZVQSYhxdVKKPUFUqEjxFZKK8SH8ApgA',
    bitcoin: 'bc1qeys6y2pvc4a4xk2vzgedv7wt73lfhcxvpxzg5g'
  };
}));
