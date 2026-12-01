import { secrets } from "base44:runtime";

// Normalizes a phone string to E.164 (best-effort). Adds +1 for 10/11-digit North American numbers.
function normalizePhone(raw: string): string {
  let clean = (raw || "").trim().replace(/[^0-9+]/g, "");
  if (!clean) return "";
  if (clean.startsWith("+")) return clean;
  if (clean.length === 10) return "+1" + clean;
  if (clean.length === 11 && clean.startsWith("1")) return "+" + clean;
  return "+" + clean;
}

// Sends an SMS via Twilio's REST API. Throws on failure so callers can decide to swallow.
export async function sendSms({ to, body }: { to: string; body: string }): Promise<boolean> {
  const accountSid = (secrets.get("TWILIO_ACCOUNT_SID") || "").trim();
  const authToken = (secrets.get("TWILIO_AUTH_TOKEN") || "").trim();
  const fromNumber = (secrets.get("TWILIO_FROM_NUMBER") || "").trim();
  if (!accountSid || !authToken || !fromNumber) {
    throw new Error("Twilio credentials not configured (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER)");
  }
  const cleanTo = normalizePhone(to);
  if (!cleanTo) throw new Error("No valid SMS recipient phone provided");

  const params = new URLSearchParams();
  params.append("To", cleanTo);
  params.append("From", fromNumber);
  params.append("Body", body);

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + btoa(`${accountSid}:${authToken}`),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Twilio SMS error: ${errText}`);
  }
  return true;
}

export function buildQuoteSmsBody({ customerName, quoteNumber, link }: { customerName?: string; quoteNumber?: string; link: string }): string {
  return `Hi ${customerName || "there"}, your quote${quoteNumber ? (" " + quoteNumber) : ""} from Tri Coast Renovations is ready to view: ${link}`.trim();
}

export function buildContractSmsBody({ customerName, quoteNumber, link }: { customerName?: string; quoteNumber?: string; link: string }): string {
  return `Hi ${customerName || "there"}, your contract${quoteNumber ? (" " + quoteNumber) : ""} from Tri Coast Renovations is ready to sign: ${link}`.trim();
}

export function buildContractAccessCodeSmsBody({ customerName, quoteNumber, code, minutes }: { customerName?: string; quoteNumber?: string; code: string; minutes?: number }): string {
  const ttl = minutes || 15;
  return `Hi ${customerName || "there"}, your Tri Coast contract${quoteNumber ? (" " + quoteNumber) : ""} access code is ${code}. It expires in ${ttl} minutes.`;
}

export function buildMaterialListSmsBody({ customerName, quoteNumber, link }: { customerName?: string; quoteNumber?: string; link?: string }): string {
  const base = `Hi ${customerName || "there"}, your finish material list${quoteNumber ? (" for quote " + quoteNumber) : ""} from Tri Coast Renovations`;
  return link ? `${base} is ready to view: ${link}` : `${base} has been emailed to you.`;
}