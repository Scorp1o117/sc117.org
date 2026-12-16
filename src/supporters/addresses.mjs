// The three receiving addresses, taken from the one place they are written:
// public/assets/support-crypto.js. That file is a plain script that assigns the addresses to
// globalThis.SC117_CRYPTO, so importing it for its side effect is all this needs and the
// Worker never carries a second copy.
import "../../public/assets/support-crypto.js";

const addresses = globalThis.SC117_CRYPTO;

if (!addresses || !addresses.evm || !addresses.solana || !addresses.bitcoin) {
  throw new Error("public/assets/support-crypto.js did not set SC117_CRYPTO");
}

export const ADDRESSES = Object.freeze({
  evm: addresses.evm,
  solana: addresses.solana,
  bitcoin: addresses.bitcoin
});
