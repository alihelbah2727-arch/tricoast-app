// Stub for npm:resend. Sends through fetch to api.resend.com exactly like the real
// client, so the harness network guard records it as an email.
export class Resend {
  constructor(key) {
    this.key = key;
    const post = async (path, payload) => {
      const res = await fetch(`https://api.resend.com${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      return res.ok ? { data, error: null } : { data: null, error: data || { statusCode: res.status } };
    };
    this.emails = { send: (payload) => post('/emails', payload) };
    this.batch = { send: (payload) => post('/emails/batch', payload) };
  }
}
export default Resend;
