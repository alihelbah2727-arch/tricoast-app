/**
 * Security finding S2 — role PINs are stored base64-encoded, not hashed.
 *
 * src/pages/RolePINManagement.jsx saves `pin_hash: btoa(pin)` and
 * src/pages/PasscodeGate.jsx verifies with `btoa(passcode) === pin_hash`.
 * base64 is an encoding, not a hash: anyone who can read a RolePIN row
 * (RolePIN.read is `true` for every signed-in user — see
 * security-entity-rules.test.js) gets the PIN back with atob(). The
 * comparison also happens in the browser, so the check can be skipped
 * client-side entirely.
 *
 * The encoding lives inline in React components (not an importable helper),
 * so the defect is asserted statically against the source.
 *
 * Convention: it.fails = confirmed defect, assertion states the CORRECT
 * behaviour. When fixed, change it.fails to it.
 */
import { describe, it, expect } from 'vitest';
import { readRepoFile, stripComments } from './lib/securitySource.js';

const mgmt = stripComments(readRepoFile('src', 'pages', 'RolePINManagement.jsx'));
const gate = stripComments(readRepoFile('src', 'pages', 'PasscodeGate.jsx'));

describe('S2 role PIN storage', () => {
  it('characterization: the stored value is btoa(pin), which atob() reverses (synthetic PIN)', () => {
    expect(mgmt).toMatch(/pin_hash\s*:\s*pinHash/);
    expect(mgmt).toMatch(/const\s+pinHash\s*=\s*btoa\(\s*pin\s*\)/);
    const synthetic = '4821';
    expect(atob(btoa(synthetic))).toBe(synthetic);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S2: PIN storage is a one-way hash (RolePINManagement does not base64-encode the PIN)', () => {
    expect(mgmt, 'RolePINManagement.jsx stores btoa(pin) — reversible').not.toMatch(/btoa\(\s*pin\s*\)/);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S2: PIN verification does not compare base64 in the browser (PasscodeGate)', () => {
    expect(gate, 'PasscodeGate.jsx compares btoa(passcode) to pin_hash client-side').not.toMatch(/btoa\(\s*passcode\s*\)/);
  });
});
