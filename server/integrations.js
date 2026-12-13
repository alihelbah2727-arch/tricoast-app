// Core.* integrations for the local server. Nothing leaves the machine: every
// call is recorded in dev_outbox and answered locally.
//
//   SendEmail / SendSMS          recorded, { success: true }
//   InvokeLLM                    recorded, placeholder answer ({} when a JSON schema is requested);
//                                with LOCAL_AI_URL set, answered by the Test Lab's AI on this PC
//   UploadFile / UploadPublicFile  saved under repo/.local-uploads, served by the server
//   UploadPrivateFile            saved the same way, returns a local-private:// file_uri
//   CreateFileSignedUrl          maps a local-private:// uri back to its served URL
//   GenerateImage                recorded, a 1x1 placeholder PNG
//   ExtractDataFromUploadedFile  recorded, { status: 'error' } (no AI locally)

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { UPLOADS_DIR, getConfigValue } from './config.js';

const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
export const LLM_PLACEHOLDER = '[Local dev server: AI is turned off. Nothing was sent to an AI service.]';

const safeName = (name) => String(name || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'file';

export async function saveUpload(file, uploadsDir = UPLOADS_DIR) {
  if (!file) throw Object.assign(new Error('UploadFile: no file given'), { status: 400 });
  let bytes;
  let name = 'file';
  let type = 'application/octet-stream';
  if (typeof Blob !== 'undefined' && file instanceof Blob) {
    bytes = Buffer.from(await file.arrayBuffer());
    name = file.name || name;
    type = file.type || type;
  } else if (typeof file === 'string') {
    // data: URL or plain text
    const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(file);
    if (m) {
      type = m[1] || type;
      bytes = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]));
    } else {
      bytes = Buffer.from(file);
      type = 'text/plain';
    }
  } else if (file instanceof ArrayBuffer || ArrayBuffer.isView(file)) {
    bytes = Buffer.from(file instanceof ArrayBuffer ? file : file.buffer);
  } else {
    throw Object.assign(new Error('UploadFile: unsupported file value'), { status: 400 });
  }
  const id = crypto.randomUUID().replace(/-/g, '');
  const fileName = safeName(name);
  fs.mkdirSync(path.join(uploadsDir, id), { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, id, fileName), bytes);
  fs.writeFileSync(path.join(uploadsDir, id, '.meta.json'), JSON.stringify({ type, size: bytes.length, original: String(name) }));
  return { id, fileName, type, size: bytes.length };
}

export function readUpload(id, fileName, uploadsDir = UPLOADS_DIR) {
  if (!/^[0-9a-f]{32}$/.test(id) || fileName !== safeName(fileName)) return null;
  const file = path.join(uploadsDir, id, fileName);
  if (!fs.existsSync(file)) return null;
  let type = 'application/octet-stream';
  try { type = JSON.parse(fs.readFileSync(path.join(uploadsDir, id, '.meta.json'), 'utf8')).type || type; } catch { /* default */ }
  return { file, type };
}

/**
 * @param {object} o
 * @param {{ record: Function }} o.outbox
 * @param {(id: string, name: string) => string} o.fileUrl  public URL of a stored upload
 * @param {string} [o.uploadsDir]
 */
export function createIntegrationHandlers({ outbox, fileUrl, uploadsDir = UPLOADS_DIR }) {
  const actorOf = async (ctx) => {
    if (ctx?.scope?.role === 'service') return `service${ctx.scope.userId ? ` (on behalf of ${ctx.scope.userId})` : ''}`;
    return ctx?.scope?.userId || 'anonymous';
  };
  const recorded = (name, fn) => async (args, ctx) => {
    const result = await fn(args || {}, ctx);
    const id = await outbox.record({ kind: 'integration', name, actor: await actorOf(ctx), payload: args, result });
    return typeof result === 'object' && result !== null && !Array.isArray(result) ? { ...result, local_outbox_id: id } : result;
  };
  const upload = async (args) => {
    const saved = await saveUpload(args.file, uploadsDir);
    return { file_url: fileUrl(saved.id, saved.fileName) };
  };

  return {
    'Core.SendEmail': recorded('Core.SendEmail', async () => ({ success: true, delivered: false })),
    'Core.SendSMS': recorded('Core.SendSMS', async () => ({ success: true, delivered: false })),
    'Core.InvokeLLM': async (args, ctx) => {
      // New UI: with LOCAL_AI_URL set (repo/.env.local), the request is answered by the Test Lab's
      // AI on this PC. Without it, or when the lab does not answer, the placeholder as before.
      let result = args?.response_json_schema ? {} : LLM_PLACEHOLDER;
      let via = 'placeholder';
      const aiUrl = getConfigValue('LOCAL_AI_URL');
      if (aiUrl && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(aiUrl) && typeof args?.prompt === 'string' && !args.file_urls?.length) {
        try {
          const r = await fetch(aiUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: args.prompt, response_json_schema: args.response_json_schema }), signal: AbortSignal.timeout(100000) });
          const body = await r.json();
          if (r.ok && body.result !== undefined && body.result !== null) { result = body.result; via = 'local AI'; }
        } catch { /* lab not running or too slow: placeholder */ }
      }
      await outbox.record({ kind: 'integration', name: 'Core.InvokeLLM', actor: await actorOf(ctx), payload: args, result: via === 'local AI' ? { via, result } : result });
      return result;
    },
    'Core.UploadFile': recorded('Core.UploadFile', upload),
    'Core.UploadPublicFile': recorded('Core.UploadPublicFile', upload),
    'Core.UploadPrivateFile': recorded('Core.UploadPrivateFile', async (args) => {
      const saved = await saveUpload(args.file, uploadsDir);
      return { file_uri: `local-private://${saved.id}/${saved.fileName}` };
    }),
    'Core.CreateFileSignedUrl': recorded('Core.CreateFileSignedUrl', async (args) => {
      const m = /^local-private:\/\/([0-9a-f]{32})\/(.+)$/.exec(String(args.file_uri || ''));
      return { signed_url: m ? fileUrl(m[1], m[2]) : String(args.file_uri || '') };
    }),
    'Core.GenerateImage': recorded('Core.GenerateImage', async () => ({ url: PNG_1PX })),
    'Core.ExtractDataFromUploadedFile': recorded('Core.ExtractDataFromUploadedFile', async () => ({
      status: 'error', details: 'Not available on the local dev server (no AI).', output: null,
    })),
  };
}
