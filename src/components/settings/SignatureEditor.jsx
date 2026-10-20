import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Copy, Loader2, Save, Send } from 'lucide-react';

// The three company logos live as inline base64 in the source HTML editor.
// We pull them from that file at load time so the copied signature works in any email client
// with no external image requests, while keeping this component lean.
const SOURCE_HTML_URL =
  'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/e54a0278e_anthony-bruni-signature-editor1.html';

const TRANSLATIONS = {
  en: {
    title: 'Senior Project Manager',
    phoneLabel: 'T',
    mobileLabel: 'M',
    emailLabel: 'E',
    websiteLabel: 'W',
    tagline: "THE HOME DEPOT'S TRUSTED NATIONAL RENOVATOR",
    notice:
      'PRIVILEGE AND CONFIDENTIALITY NOTICE: This email and any attached files are intended for the named addressee only. It contains information which may be confidential, legally privileged, and protected by copyright. Unless you are authorized by the addressee, you may not copy this email or any attached files, use them, or disclose them to anyone else. If you received this in error, please notify the sender by replying to this email immediately and delete this message.',
  },
  fr: {
    title: 'Directeur principal de projets',
    phoneLabel: 'Tél',
    mobileLabel: 'Cell',
    emailLabel: 'Courriel',
    websiteLabel: 'Site',
    tagline: 'LE RÉNOVATEUR NATIONAL DE CONFIANCE DE HOME DEPOT',
    notice:
      "AVIS DE CONFIDENTIALITÉ : Ce courriel et les fichiers joints qui l'accompagnent sont destinés uniquement au destinataire nommé. Il peut contenir des renseignements confidentiels, protégés par le secret professionnel et le droit d'auteur. À moins d'y être autorisé par le destinataire, vous ne pouvez pas copier ce courriel ou les fichiers joints, les utiliser ou les divulguer à qui que ce soit. Si vous l'avez reçu par erreur, veuillez en aviser l'expéditeur en répondant immédiatement à ce courriel, puis supprimer ce message.",
  },
};

const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');

function buildSignatureHTML(f, logos) {
  const color = f.colorHex || '#E8632C';
  const logoDefs = [];
  if (f.showTri) logoDefs.push({ src: logos.tri, alt: 'TriCoast Renovations', w: 130 });
  if (f.showHD) logoDefs.push({ src: logos.hd, alt: 'The Home Depot Services', w: 52 });
  if (f.showCera) logoDefs.push({ src: logos.cera, alt: 'Cera Stone Ltd', w: 72 });

  const logoCells = logoDefs
    .map(
      (l, i) =>
        `<td style="vertical-align:middle; padding-right:16px; ${
          i === 0 ? '' : 'border-left:1px solid #e5e5e5; padding-left:16px;'
        }"><img src="${l.src}" alt="${l.alt}" width="${l.w}" style="display:block;"></td>`
    )
    .join('');

  const logoRow =
    logoDefs.length > 0
      ? `<tr><td style="padding-top:16px;"><table cellpadding="0" cellspacing="0" border="0"><tr>${logoCells}</tr></table></td></tr>`
      : '';

  return `<table cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff; padding:20px; border-collapse:collapse; max-width:540px;">
  <tr>
    <td style="width:5px; background-color:${color}; border-radius:3px;">&nbsp;</td>
    <td style="width:16px;">&nbsp;</td>
    <td style="vertical-align:top;">
      <table cellpadding="0" cellspacing="0" border="0">
        <tr><td style="padding-bottom:2px;"><span style="font-family:Arial, Helvetica, sans-serif; font-size:17px; font-weight:bold; color:#1a1a1a;">${esc(f.name)}</span></td></tr>
        <tr><td style="padding-bottom:12px;"><span style="font-family:Arial, Helvetica, sans-serif; font-size:13px; color:${color}; font-weight:bold; letter-spacing:0.3px;">${esc(f.title).toUpperCase()}</span></td></tr>
        <tr><td style="padding-bottom:4px; font-family:Arial, Helvetica, sans-serif; font-size:13px; color:#444444;"><span style="color:#1a1a1a; font-weight:bold;">${esc(f.phoneLabel)}</span>&nbsp;&nbsp;${esc(f.phone)}</td></tr>
        <tr><td style="padding-bottom:4px; font-family:Arial, Helvetica, sans-serif; font-size:13px; color:#444444;"><span style="color:#1a1a1a; font-weight:bold;">${esc(f.mobileLabel)}</span>&nbsp; ${esc(f.mobile)}</td></tr>
        <tr><td style="padding-bottom:4px; font-family:Arial, Helvetica, sans-serif; font-size:13px; color:#444444;"><span style="color:#1a1a1a; font-weight:bold;">${esc(f.emailLabel)}</span>&nbsp;&nbsp;<a href="mailto:${esc(f.email)}" style="color:${color}; text-decoration:none;">${esc(f.email)}</a></td></tr>
        <tr><td style="padding-bottom:16px; font-family:Arial, Helvetica, sans-serif; font-size:13px; color:#444444;"><span style="color:#1a1a1a; font-weight:bold;">${esc(f.websiteLabel)}</span>&nbsp; <a href="https://${esc(f.website)}" style="color:${color}; text-decoration:none;">${esc(f.website)}</a></td></tr>
        <tr><td style="padding-bottom:14px; border-bottom:1px solid #e5e5e5; font-size:1px; line-height:1px;">&nbsp;</td></tr>
        ${logoRow}
        <tr><td style="padding-top:12px; padding-bottom:2px;"><span style="font-family:Arial, Helvetica, sans-serif; font-size:11px; font-weight:bold; color:${color}; letter-spacing:0.3px;">${esc(f.tagline)}</span></td></tr>
        <tr><td style="padding-top:14px;"><span style="font-family:Arial, Helvetica, sans-serif; font-size:9px; color:#999999; line-height:14px;">${esc(f.notice)}</span></td></tr>
      </table>
    </td>
  </tr>
</table>`;
}

export default function SignatureEditor({ embedded = false }) {
  const { user } = useAuth();
  const [lang, setLang] = useState('en');
  const [logos, setLogos] = useState({});
  const [logoError, setLogoError] = useState(false);
  const [fields, setFields] = useState({
    name: 'Anthony Bruni',
    title: TRANSLATIONS.en.title,
    phoneLabel: TRANSLATIONS.en.phoneLabel,
    phone: '888-510-RENO',
    mobileLabel: TRANSLATIONS.en.mobileLabel,
    mobile: '416-881-2172',
    emailLabel: TRANSLATIONS.en.emailLabel,
    email: 'Anthony.Bruni@tricoastrenos.com',
    websiteLabel: TRANSLATIONS.en.websiteLabel,
    website: 'www.tricoastrenos.com',
    tagline: TRANSLATIONS.en.tagline,
    notice: TRANSLATIONS.en.notice,
    colorHex: '#E8632C',
  });
  const [showTri, setShowTri] = useState(true);
  const [showHD, setShowHD] = useState(true);
  const [showCera, setShowCera] = useState(true);
  const [copyStatus, setCopyStatus] = useState('');
  const [recipient, setRecipient] = useState('');
  const [sending, setSending] = useState(false);
  const [sendStatus, setSendStatus] = useState('');
  const [savedId, setSavedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedStatus, setSavedStatus] = useState('');
  const previewRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(SOURCE_HTML_URL)
      .then((r) => r.text())
      .then(async (html) => {
        const extract = (key) => {
          const re = new RegExp(`${key}:\\s*"(data:image\\/png;base64,[^"]+)"`);
          const m = html.match(re);
          return m ? m[1] : '';
        };
        const triB64 = extract('tri');
        const hdB64 = extract('hd');
        const ceraB64 = extract('cera');

        // Upload each logo as a public file so the image URLs render in all email
        // clients. Base64 data-URI images are stripped by Outlook (and many web
        // clients), which is why logos show as broken images in sent emails.
        const uploadDataUrl = async (dataUrl, name) => {
          if (!dataUrl) return '';
          try {
            const res = await fetch(dataUrl);
            const blob = await res.blob();
            const file = new File([blob], name, { type: blob.type || 'image/png' });
            const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
            return file_url || '';
          } catch { return ''; }
        };
        const [tri, hd, cera] = await Promise.all([
          uploadDataUrl(triB64, 'tricoast-logo.png'),
          uploadDataUrl(hdB64, 'home-depot-logo.png'),
          uploadDataUrl(ceraB64, 'cera-stone-logo.png'),
        ]);
        if (!cancelled) setLogos({ tri, hd, cera });
      })
      .catch(() => setLogoError(true));
    return () => { cancelled = true; };
  }, []);

  // Load the current user's saved signature (if any), or prefill name/email.
  useEffect(() => {
    (async () => {
      try {
        const me = user;
        if (!me) return;
        const rows = await base44.entities.EmailSignature.filter({ user_email: me.email });
        const existing = rows && rows[0];
        if (existing) {
          setFields((prev) => ({
            ...prev,
            name: existing.full_name || prev.name,
            title: existing.job_title || prev.title,
            phone: existing.phone || prev.phone,
            mobile: existing.mobile || prev.mobile,
            email: existing.email || prev.email,
            website: existing.website || prev.website,
            tagline: existing.tagline || prev.tagline,
            notice: existing.notice || prev.notice,
            colorHex: existing.color_hex || prev.colorHex,
          }));
          setLang(existing.language || 'en');
          setShowTri(existing.show_tri !== false);
          setShowHD(existing.show_hd !== false);
          setShowCera(existing.show_cera !== false);
          if (existing.id) setSavedId(existing.id);
        } else {
          setFields((prev) => ({
            ...prev,
            name: me.full_name || prev.name,
            email: me.email || prev.email,
          }));
        }
      } catch (e) { /* ignore — user may not be signed in */ }
    })();
  }, []);

  const allFields = { ...fields, showTri, showHD, showCera };
  const logosReady = !logoError && logos.tri && logos.hd && logos.cera;
  const signatureHTML = useMemo(
    () => (logosReady ? buildSignatureHTML(allFields, logos) : ''),
    [allFields, logos, logosReady]
  );

  const set = (key) => (e) => setFields((prev) => ({ ...prev, [key]: e.target.value }));

  const applyLanguage = (newLang) => {
    setLang(newLang);
    const t = TRANSLATIONS[newLang];
    setFields((prev) => ({
      ...prev,
      title: t.title,
      phoneLabel: t.phoneLabel,
      mobileLabel: t.mobileLabel,
      emailLabel: t.emailLabel,
      websiteLabel: t.websiteLabel,
      tagline: t.tagline,
      notice: t.notice,
    }));
  };

  const onColorChange = (hex) => setFields((prev) => ({ ...prev, colorHex: hex }));

  const copySignature = async () => {
    if (!signatureHTML) return;
    try {
      const blob = new Blob([signatureHTML], { type: 'text/html' });
      const item = new ClipboardItem({ 'text/html': blob });
      await navigator.clipboard.write([item]);
      setCopyStatus('Copied! Paste directly into your email client’s signature box.');
    } catch (e) {
      if (previewRef.current) {
        const range = document.createRange();
        range.selectNodeContents(previewRef.current);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand('copy');
        sel.removeAllRanges();
        setCopyStatus('Copied! Paste directly into your email client’s signature box.');
      }
    }
    setTimeout(() => setCopyStatus(''), 4000);
  };

  const sendSignature = async () => {
    const to = recipient.trim();
    if (!to) {
      setSendStatus('Enter a recipient email.');
      return;
    }
    if (!signatureHTML) return;
    setSending(true);
    setSendStatus('');
    try {
      await base44.integrations.Core.SendEmail({
        to,
        subject: 'Your TriCoast Email Signature',
        body: `<p>Here is your new email signature. Copy and paste it into your email client’s signature settings:</p>${signatureHTML}`,
      });
      setSendStatus(`Sent to ${to}`);
      setRecipient('');
    } catch (e) {
      setSendStatus('Failed to send — recipient must be a registered app user.');
    } finally {
      setSending(false);
      setTimeout(() => setSendStatus(''), 6000);
    }
  };

  const saveSignature = async () => {
    if (!signatureHTML) return;
    setSaving(true);
    setSavedStatus('');
    try {
      const me = user;
      if (!me) {
        setSavedStatus('You must be signed in to save your signature.');
        return;
      }
      // The rendered signature HTML (with inline base64 logos) is too large for
      // an entity field, so upload it as a file and store the returned URL. A
      // File (with a filename) must be used — a raw Blob can't be serialized into
      // the multipart form and the upload rejects it as an empty `file` field.
      const blob = new Blob([signatureHTML], { type: 'text/html' });
      const file = new File([blob], `signature-${me.email || 'user'}.html`, { type: 'text/html' });
      const uploaded = await base44.integrations.Core.UploadPublicFile({ file });
      const signatureHtmlUrl = uploaded?.file_url || '';
      if (!signatureHtmlUrl) {
        setSavedStatus('Failed to save: could not upload signature.');
        return;
      }
      const payload = {
        user_email: me.email,
        full_name: fields.name,
        job_title: fields.title,
        phone: fields.phone,
        mobile: fields.mobile,
        email: fields.email,
        website: fields.website,
        tagline: fields.tagline,
        notice: fields.notice,
        color_hex: fields.colorHex,
        language: lang,
        show_tri: showTri,
        show_hd: showHD,
        show_cera: showCera,
        signature_html_url: signatureHtmlUrl,
      };
      if (savedId) {
        await base44.entities.EmailSignature.update(savedId, payload);
      } else {
        const created = await base44.entities.EmailSignature.create(payload);
        if (created && created.id) setSavedId(created.id);
      }
      setSavedStatus('Signature saved — it will be embedded in your outgoing emails.');
    } catch (e) {
      setSavedStatus('Failed to save: ' + (e?.message || 'unknown error'));
    } finally {
      setSaving(false);
      setTimeout(() => setSavedStatus(''), 6000);
    }
  };

  return (
    <div>
      {!embedded && (
        <>
          <h1 className="text-lg font-bold mb-1">Signature Editor</h1>
          <p className="text-sm text-muted-foreground mb-5">
            Edit the fields on the left — the signature updates live. Switch languages below to auto-fill French
            translations (you can still tweak any field by hand). When ready, click “Save My Signature” and it will be
            automatically embedded in your outgoing quote, contract, material list, PO and scope emails.
          </p>
        </>
      )}

      <div className="flex gap-2 mb-5">
        <button
          onClick={() => applyLanguage('en')}
          className={`px-4 py-1.5 rounded-full text-sm font-bold border transition-colors ${
            lang === 'en' ? 'bg-primary text-white border-primary' : 'bg-card text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          English
        </button>
        <button
          onClick={() => applyLanguage('fr')}
          className={`px-4 py-1.5 rounded-full text-sm font-bold border transition-colors ${
            lang === 'fr' ? 'bg-primary text-white border-primary' : 'bg-card text-muted-foreground border-border hover:text-foreground'
          }`}
        >
          Français
        </button>
      </div>

      <div className="flex flex-wrap gap-6 items-start">
        {/* Editor */}
        <div className="bg-card rounded-lg p-5 shadow-sm flex-1 min-w-[320px]">
          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-0 mb-1">Full Name</Label>
          <Input value={fields.name} onChange={set('name')} />

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Job Title</Label>
          <Input value={fields.title} onChange={set('title')} />

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Phone Label / Office Phone</Label>
          <div className="flex gap-2">
            <Input value={fields.phoneLabel} onChange={set('phoneLabel')} className="max-w-[60px]" />
            <Input value={fields.phone} onChange={set('phone')} />
          </div>

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Mobile Label / Mobile Phone</Label>
          <div className="flex gap-2">
            <Input value={fields.mobileLabel} onChange={set('mobileLabel')} className="max-w-[60px]" />
            <Input value={fields.mobile} onChange={set('mobile')} />
          </div>

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Email Label / Email</Label>
          <div className="flex gap-2">
            <Input value={fields.emailLabel} onChange={set('emailLabel')} className="max-w-[60px]" />
            <Input value={fields.email} onChange={set('email')} />
          </div>

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Website Label / Website</Label>
          <div className="flex gap-2">
            <Input value={fields.websiteLabel} onChange={set('websiteLabel')} className="max-w-[60px]" />
            <Input value={fields.website} onChange={set('website')} />
          </div>

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Tagline</Label>
          <Input value={fields.tagline} onChange={set('tagline')} />

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Confidentiality Notice</Label>
          <Textarea value={fields.notice} onChange={set('notice')} rows={4} className="text-[11px] resize-y" />

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Brand Color</Label>
          <div className="flex items-center gap-2.5">
            <input
              type="color"
              value={fields.colorHex}
              onChange={(e) => onColorChange(e.target.value)}
              className="w-11 h-9 p-0.5 cursor-pointer rounded border border-border"
            />
            <Input value={fields.colorHex} onChange={(e) => onColorChange(e.target.value)} className="max-w-[110px]" />
          </div>

          <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-4 mb-1">Logos to show</Label>
          <label className="flex items-center gap-2 mt-1 cursor-pointer">
            <input type="checkbox" checked={showTri} onChange={(e) => setShowTri(e.target.checked)} className="w-4 h-4" />
            <span className="text-sm">TriCoast Renovations</span>
          </label>
          <label className="flex items-center gap-2 mt-1 cursor-pointer">
            <input type="checkbox" checked={showHD} onChange={(e) => setShowHD(e.target.checked)} className="w-4 h-4" />
            <span className="text-sm">Home Depot Services</span>
          </label>
          <label className="flex items-center gap-2 mt-1 cursor-pointer">
            <input type="checkbox" checked={showCera} onChange={(e) => setShowCera(e.target.checked)} className="w-4 h-4" />
            <span className="text-sm">Cera Stone Ltd</span>
          </label>

          <Button onClick={copySignature} disabled={!logosReady} className="w-full mt-5 gap-2">
            {!logosReady ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
            {logosReady ? 'Copy Signature (HTML)' : 'Loading logos...'}
          </Button>
          {copyStatus && <div className="text-xs text-emerald-600 mt-2 text-center">{copyStatus}</div>}

          <Button onClick={saveSignature} disabled={!logosReady || saving} variant="secondary" className="w-full mt-2 gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save My Signature
          </Button>
          {savedStatus && (
            <div className={`text-xs mt-2 text-center ${savedStatus.startsWith('Signature saved') ? 'text-emerald-600' : 'text-red-600'}`}>
              {savedStatus}
            </div>
          )}

          <div className="mt-4 pt-4 border-t">
            <Label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-1">Send to a recipient (registered app user)</Label>
            <div className="flex gap-2">
              <Input
                type="email"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="name@tricoastrenos.com"
                disabled={sending || !logosReady}
              />
              <Button variant="outline" onClick={sendSignature} disabled={sending || !logosReady} className="gap-2 shrink-0">
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Send
              </Button>
            </div>
            {sendStatus && (
              <div className={`text-xs mt-2 text-center ${sendStatus.startsWith('Sent') ? 'text-emerald-600' : 'text-red-600'}`}>
                {sendStatus}
              </div>
            )}
          </div>
        </div>

        {/* Preview */}
        <div className="bg-card rounded-lg p-5 shadow-sm flex-1 min-w-[320px]">
          <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-3">Live Preview</div>
          {!logosReady ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              {logoError ? 'Could not load logos.' : 'Loading signature...'}
            </div>
          ) : (
            <div ref={previewRef} dangerouslySetInnerHTML={{ __html: signatureHTML }} />
          )}
        </div>
      </div>
    </div>
  );
}