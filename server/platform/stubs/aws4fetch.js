// Stub for npm:aws4fetch. No signing; requests go through globalThis.fetch, which
// the harness replaces with its recording network guard.
export class AwsClient {
  constructor(config) { this.config = config; }
  async fetch(input, init = {}) {
    const headers = new Headers(init.headers || {});
    headers.set('x-fake-aws-signed', 'true');
    return fetch(input, { ...init, headers });
  }
  async sign(input, init = {}) { return new Request(input, init); }
}
export default { AwsClient };
