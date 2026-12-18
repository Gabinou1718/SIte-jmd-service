'use strict';
/**
 * Serveur du site JMD Services — Node >= 20, aucune dépendance.
 *  - sert ./dist (pages statiques) avec en-têtes de sécurité, compression et cache
 *  - POST /api/devis : validation, anti-spam, envoi de l'e-mail (Resend) — rien n'est stocké
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const PROD = process.env.NODE_ENV === 'production';
const DIST = path.join(__dirname, 'dist');
const OUTBOX = path.join(__dirname, 'data', 'outbox');

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/ introuvable : lancez d\'abord « npm run build ».');
  process.exit(1);
}
const CONFIG = JSON.parse(fs.readFileSync(path.join(DIST, '.server-config.json'), 'utf8'));

/* ------------------------------------------------------------------ */
/* Paramètres du formulaire                                             */
/* ------------------------------------------------------------------ */
const MAX_BODY = 16 * 1024 * 1024; // 16 Mo au total
const MAX_FILES = 4;
const MAX_FILE = 5 * 1024 * 1024; // 5 Mo par photo
const MIN_FILL_MS = 2500; // un humain met plus de 2,5 s à remplir le formulaire
const RATE_MAX = 5; // demandes par IP et par heure
const RATE_WINDOW = 60 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml']);

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  'frame-src https://www.google.com',
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

function securityHeaders(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (PROD) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

/* ------------------------------------------------------------------ */
/* Fichiers statiques                                                   */
/* ------------------------------------------------------------------ */
const zCache = new Map(); // clé : chemin|mtime|encodage

function send(req, res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function serveFile(req, res, file, status = 200, query = '') {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(req, res);
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const headers = { 'Content-Type': type, ETag: etag, Vary: 'Accept-Encoding' };
    // Fichiers versionnés (?v=hash) : cache long. Pages HTML : toujours revalidées.
    headers['Cache-Control'] = ext === '.html' ? 'no-cache' : /(^|&)v=/.test(query) ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
    if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }

    const accept = String(req.headers['accept-encoding'] || '');
    const enc = COMPRESSIBLE.has(ext) ? (/\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : '') : '';
    fs.readFile(file, (e, data) => {
      if (e) return notFound(req, res);
      if (enc) {
        const key = `${file}|${st.mtimeMs}|${enc}`;
        let z = zCache.get(key);
        if (!z) {
          z = enc === 'br' ? zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }) : zlib.gzipSync(data, { level: 9 });
          zCache.set(key, z);
        }
        headers['Content-Encoding'] = enc;
        data = z;
      }
      res.writeHead(status, { ...headers, 'Content-Length': data.length });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  });
}

function notFound(req, res) {
  const f = path.join(DIST, '404.html');
  if (res.headersSent) return res.end();
  fs.readFile(f, (err, data) => {
    if (err) return send(req, res, 404, 'Page introuvable', { 'Content-Type': 'text/plain; charset=utf-8' });
    send(req, res, 404, data, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  });
}

function handleStatic(req, res, pathname, query) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return notFound(req, res); }
  if (rel.includes('\0')) return notFound(req, res);
  const parts = rel.split('/').filter(Boolean);
  if (parts.some((p) => p.startsWith('.') || p === '..')) return notFound(req, res); // pas de fichiers cachés
  let file = path.join(DIST, ...parts);
  if (!file.startsWith(DIST)) return notFound(req, res);
  // Les pages sont des dossiers : /contact -> /contact/ (redirection permanente)
  if (!path.extname(rel) && !rel.endsWith('/')) {
    res.writeHead(301, { Location: rel + '/' + (query ? '?' + query : '') });
    return res.end();
  }
  if (rel.endsWith('/') || !path.extname(rel)) file = path.join(file, 'index.html');
  serveFile(req, res, file, 200, query);
}

/* ------------------------------------------------------------------ */
/* Lecture du corps + multipart                                         */
/* ------------------------------------------------------------------ */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) { req.resume(); return reject(Object.assign(new Error('too_large'), { code: 413 })); }
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { req.destroy(); return reject(Object.assign(new Error('too_large'), { code: 413 })); }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!m) throw Object.assign(new Error('bad_request'), { code: 400 });
  const boundary = Buffer.from('--' + (m[1] || m[2]));
  const fields = {}; const files = [];
  let pos = buf.indexOf(boundary);
  while (pos !== -1) {
    const start = pos + boundary.length;
    if (buf.slice(start, start + 2).toString() === '--') break;
    const next = buf.indexOf(boundary, start);
    if (next === -1) break;
    const part = buf.slice(start + 2, next - 2); // retire CRLF avant et après
    const sep = part.indexOf('\r\n\r\n');
    if (sep !== -1) {
      const head = part.slice(0, sep).toString('utf8');
      const data = part.slice(sep + 4);
      const name = /name="([^"]*)"/i.exec(head);
      const filename = /filename="([^"]*)"/i.exec(head);
      if (name) {
        if (filename) { if (filename[1] && data.length) files.push({ field: name[1], filename: filename[1], data }); }
        else fields[name[1]] = data.toString('utf8');
      }
    }
    pos = next;
  }
  return { fields, files };
}

function imageKind(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
  if (b.length > 8 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', type: 'image/png' };
  if (b.length > 12 && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return { ext: 'webp', type: 'image/webp' };
  return null;
}

/* ------------------------------------------------------------------ */
/* Anti-spam : limitation par IP                                        */
/* ------------------------------------------------------------------ */
const hits = new Map();
function clientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || req.socket.remoteAddress || 'inconnu';
}
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW);
  if (list.length >= RATE_MAX) { hits.set(ip, list); return true; }
  list.push(now); hits.set(ip, list);
  return false;
}
setInterval(() => { const now = Date.now(); for (const [ip, l] of hits) if (!l.some((t) => now - t < RATE_WINDOW)) hits.delete(ip); }, 10 * 60 * 1000).unref();

/* ------------------------------------------------------------------ */
/* Envoi de l'e-mail                                                    */
/* ------------------------------------------------------------------ */
class NotConfigured extends Error {}
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const oneLine = (s) => String(s).replace(/[\r\n\t]+/g, ' ').trim();

async function sendMail({ replyTo, subject, text, html, attachments }) {
  const mode = process.env.MAIL_MODE || (process.env.RESEND_API_KEY ? 'resend' : 'none');
  if (mode === 'file') {
    if (PROD) console.warn('MAIL_MODE=file en production : les demandes sont écrites sur le disque.');
    const id = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = path.join(OUTBOX, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'message.json'), JSON.stringify({ replyTo, subject, text, files: attachments.map((a) => a.filename) }, null, 2));
    attachments.forEach((a) => fs.writeFileSync(path.join(dir, a.filename), Buffer.from(a.content, 'base64')));
    return;
  }
  if (mode === 'resend') {
    const { RESEND_API_KEY, MAIL_FROM, CONTACT_TO } = process.env;
    if (!RESEND_API_KEY || !MAIL_FROM || !CONTACT_TO) throw new NotConfigured('RESEND_API_KEY, MAIL_FROM ou CONTACT_TO manquant');
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: MAIL_FROM, to: CONTACT_TO.split(',').map((s) => s.trim()), reply_to: replyTo, subject, text, html, attachments }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`Resend a répondu ${r.status} : ${(await r.text()).slice(0, 300)}`);
    return;
  }
  throw new NotConfigured('MAIL_MODE=none');
}

/* ------------------------------------------------------------------ */
/* POST /api/devis                                                      */
/* ------------------------------------------------------------------ */
function reply(req, res, status, payload, redirectOk = '/merci/') {
  const wantsJson = String(req.headers.accept || '').includes('application/json');
  if (wantsJson) return send(req, res, status, JSON.stringify(payload), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  // Repli sans JavaScript
  if (payload.ok) { res.writeHead(303, { Location: redirectOk }); return res.end(); }
  const page = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Envoi impossible</title><body><h1>Envoi impossible</h1><p>${escHtml(payload.error)}</p><p><a href="/contact/#devis">Retour au formulaire</a></p></body></html>`;
  send(req, res, status, page, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
}

async function handleDevis(req, res) {
  if (PROD) {
    const origin = req.headers.origin;
    if (origin) {
      let ok = false;
      try { ok = new URL(origin).host === req.headers.host; } catch { /* origine invalide */ }
      if (!ok) return reply(req, res, 403, { ok: false, error: 'Origine non autorisée.' });
    }
  }
  const ctype = String(req.headers['content-type'] || '');
  if (!ctype.toLowerCase().startsWith('multipart/form-data')) return reply(req, res, 400, { ok: false, error: 'Requête invalide.' });

  let parsed;
  try {
    parsed = parseMultipart(await readBody(req, MAX_BODY), ctype);
  } catch (e) {
    if (e.code === 413) return reply(req, res, 413, { ok: false, error: 'Les photos sont trop volumineuses. Envoyez-en moins ou des fichiers plus légers.' });
    return reply(req, res, 400, { ok: false, error: 'Requête invalide.' });
  }
  const { fields: f, files } = parsed;

  // Champ piège : un robot le remplit, un humain ne le voit pas. On répond « ok » sans rien envoyer.
  if (f.website) return reply(req, res, 200, { ok: true });
  if (f.t !== undefined && Number(f.t) < MIN_FILL_MS) return reply(req, res, 400, { ok: false, error: 'Envoi trop rapide. Merci de réessayer dans un instant.' });

  const ip = clientIp(req);
  if (rateLimited(ip)) return reply(req, res, 429, { ok: false, error: 'Trop de demandes depuis votre connexion. Réessayez plus tard ou appelez-nous.' });

  const nom = oneLine(f.nom || '');
  const email = oneLine(f.email || '');
  const telephone = oneLine(f.telephone || '');
  const travaux = String(f.travaux || '');
  const description = String(f.description || '').replace(/\r\n/g, '\n').trim();
  const errors = [];
  if (nom.length < 2 || nom.length > 120) errors.push('le nom et prénom');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) errors.push('l\'adresse e-mail');
  if (!/^[+\d][\d\s.\-()]{7,24}$/.test(telephone) || telephone.replace(/\D/g, '').length < 9) errors.push('le numéro de téléphone');
  if (!Object.prototype.hasOwnProperty.call(CONFIG.travaux, travaux)) errors.push('le type de travaux');
  if (description.length < 10 || description.length > 4000) errors.push('la description du projet (10 caractères minimum)');
  if (!['1', 'on', 'true'].includes(String(f.consent || ''))) errors.push('votre accord pour le traitement de la demande');
  if (errors.length) return reply(req, res, 400, { ok: false, error: `Vérifiez ${errors.join(', ')}.` });

  const photos = files.filter((x) => x.field === 'photos');
  if (photos.length > MAX_FILES) return reply(req, res, 400, { ok: false, error: `Vous pouvez joindre ${MAX_FILES} photos au maximum.` });
  const attachments = [];
  for (const [i, p] of photos.entries()) {
    const kind = imageKind(p.data);
    if (!kind) return reply(req, res, 400, { ok: false, error: 'Seules les photos JPEG, PNG ou WebP sont acceptées.' });
    if (p.data.length > MAX_FILE) return reply(req, res, 400, { ok: false, error: 'Une photo dépasse 5 Mo. Choisissez une image plus légère.' });
    attachments.push({ filename: `photo-${i + 1}.${kind.ext}`, content: p.data.toString('base64') });
  }

  const label = CONFIG.travaux[travaux];
  const text = [
    `Nouvelle demande de devis reçue via le site ${CONFIG.siteName}`, '',
    `Nom : ${nom}`, `E-mail : ${email}`, `Téléphone : ${telephone}`, `Type de travaux : ${label}`,
    `Photos jointes : ${attachments.length}`, '', 'Description du projet :', description, '',
    '— Consentement au traitement de la demande donné sur le formulaire.',
  ].join('\n');
  const html = `<h2>Nouvelle demande de devis</h2><table cellpadding="6" style="border-collapse:collapse">` +
    [['Nom', nom], ['E-mail', email], ['Téléphone', telephone], ['Type de travaux', label], ['Photos jointes', attachments.length]]
      .map(([k, v]) => `<tr><td><strong>${k}</strong></td><td>${escHtml(v)}</td></tr>`).join('') +
    `</table><h3>Description du projet</h3><p style="white-space:pre-wrap">${escHtml(description)}</p>`;

  try {
    await sendMail({ replyTo: email, subject: `Demande de devis : ${nom} (${label})`.slice(0, 200), text, html, attachments });
  } catch (e) {
    if (e instanceof NotConfigured) {
      console.error('Formulaire non configuré :', e.message);
      return reply(req, res, 503, { ok: false, error: 'L\'envoi des demandes n\'est pas encore activé sur ce site. Merci d\'appeler le 06 25 66 62 63.' });
    }
    console.error('Échec de l\'envoi :', e.message);
    return reply(req, res, 502, { ok: false, error: 'L\'envoi a échoué. Réessayez dans quelques minutes ou appelez le 06 25 66 62 63.' });
  }
  console.log(`Demande de devis envoyée (${attachments.length} photo(s)).`); // aucune donnée personnelle dans les logs
  return reply(req, res, 200, { ok: true });
}

/* ------------------------------------------------------------------ */
/* Routeur                                                              */
/* ------------------------------------------------------------------ */
const server = http.createServer(async (req, res) => {
  try {
    securityHeaders(res);
    const url = new URL(req.url, 'http://x');
    const { pathname } = url;

    if (pathname === '/healthz') return send(req, res, 200, 'ok', { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });

    // HTTPS obligatoire en production (Render signale le protocole d'origine)
    if (PROD && req.headers['x-forwarded-proto'] === 'http') {
      res.writeHead(301, { Location: `https://${req.headers.host}${req.url}` });
      return res.end();
    }

    if (pathname === '/api/devis') {
      if (req.method === 'POST') return await handleDevis(req, res);
      return send(req, res, 405, 'Méthode non autorisée', { Allow: 'POST', 'Content-Type': 'text/plain; charset=utf-8' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, 'Méthode non autorisée', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    handleStatic(req, res, pathname, url.search.slice(1));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(req, res, 500, 'Erreur interne', { 'Content-Type': 'text/plain; charset=utf-8' });
    else res.end();
  }
});

server.headersTimeout = 20000;
server.requestTimeout = 60000;
if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`JMD Services : http://localhost:${PORT} (${PROD ? 'production' : 'développement'})`));
}
module.exports = server;
