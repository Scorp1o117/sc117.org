// The two error shapes the endpoints answer with. A ClaimError is the visitor's problem (the
// transaction is not ours, it failed, it was already claimed) and carries a code the page turns
// into its own bilingual sentence; anything else is ours and answers 500.

export class ClaimError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "ClaimError";
    this.code = code;
    this.status = status;
  }
}

/** The chain or the storage could not be reached: never treat this as a pass. */
export class UnavailableError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = "UnavailableError";
    this.status = status;
  }
}
