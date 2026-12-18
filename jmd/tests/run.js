'use strict';
/* Tests de bout en bout : lancer avec « npm run check » (génère le site, démarre le serveur, vérifie). */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUTBOX = path.join(ROOT, 'data', 'outbox');
let passed = 0; const failed = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name); } catch (e) { failed.push(name); console.log('  ECHEC', name, '\n       ', e.message); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function start(port, env) {
  const p = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), ...env }, stdio: 'ignore' });
  return p;
}
async function ready(base) { for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/healthz')).ok) return; } catch { /* attente */ } await wait(100); } throw new Error('serveur non démarré'); }

// PNG 1x1 valide
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
function form(over = {}, photos = []) {
  const fd = new FormData();
  const base = { nom: 'Marie Dupont', email: 'marie@example.org', telephone: '06 12 34 56 78', travaux: 'sols-murs', description: 'Pose de parquet dans un salon de 25 m2.', consent: '1', t: '6000', ...over };
  for (const [k, v] of Object.entries(base)) if (v !== null) fd.append(k, v);
  photos.forEach((b, i) => fd.append('photos', new Blob([b.data], { type: b.type }), b.name || `p${i}.png`));
  return fd;
}
const post = (base, fd, ip = '10.0.0.1') => fetch(base + '/api/devis', { method: 'POST', body: fd, headers: { Accept: 'application/json', 'X-Forwarded-For': ip } });
const listOutbox = () => (fs.existsSync(OUTBOX) ? fs.readdirSync(OUTBOX) : []);

(async () => {
  fs.rmSync(OUTBOX, { recursive: true, force: true });
  const A = 3411, B = 3412;
  const baseA = `http://127.0.0.1:${A}`, baseB = `http://127.0.0.1:${B}`;
  const sA = start(A, { MAIL_MODE: 'file' });
  const sB = start(B, { MAIL_MODE: 'none' });
  try {
    await ready(baseA); await ready(baseB);

    console.log('\nPages et SEO');
    const slugs = ['', 'notre-entreprise', 'nos-prestations', 'nos-realisations', 'avis-clients', 'contact', 'mentions-legales', 'politique-de-confidentialite', 'merci'];
    for (const s of slugs) {
      await test(`/${s} répond 200 avec un seul h1, un titre et une description`, async () => {
        const r = await fetch(`${baseA}/${s}${s ? '/' : ''}`); assert.equal(r.status, 200);
        const h = await r.text();
        assert.equal((h.match(/<h1[ >]/g) || []).length, 1, 'un seul h1');
        assert.match(h, /<html lang="fr"/); assert.match(h, /<title>[^<]{10,}/); assert.match(h, /<meta name="description" content="[^"]{40,}/);
        for (const m of h.matchAll(/<img\b[^>]*>/g)) assert.match(m[0], /\balt=/, 'img sans alt');
      });
    }
    await test('page d\'accueil : titre principal, boutons demandés et aucun faux avis', async () => {
      const h = await (await fetch(baseA + '/')).text();
      assert.match(h, /Donnez une nouvelle vie à votre intérieur/);
      assert.match(h, /Demander un devis gratuit/); assert.match(h, /Découvrir nos réalisations/);
      assert.match(h, /35 ans/); assert.match(h, /href="tel:\+33625666263"/);
      assert.ok(!/class="review"/.test(h), 'aucun avis ne doit être inventé');
    });
    await test('contact : adresse, téléphone, formulaire et carte (chargée au clic)', async () => {
      const h = await (await fetch(baseA + '/contact/')).text();
      assert.match(h, /45 allée des Aubépines/); assert.match(h, /76230 Isneauville/); assert.match(h, /06 25 66 62 63/);
      for (const n of ['nom', 'email', 'telephone', 'travaux', 'description', 'photos', 'consent']) assert.match(h, new RegExp(`name="${n}"`));
      assert.ok(!/<iframe/.test(h), 'pas d\'iframe Google avant consentement');
      assert.match(h, /data-src="https:\/\/www\.google\.com\/maps\?q=/);
      assert.match(h, /application\/ld\+json/);
    });
    await test('robots.txt et sitemap.xml', async () => {
      const r = await (await fetch(baseA + '/robots.txt')).text(); assert.match(r, /Sitemap: /); assert.match(r, /Disallow: \/api\//);
      const s = await (await fetch(baseA + '/sitemap.xml')).text();
      assert.equal((s.match(/<loc>/g) || []).length, 8); assert.ok(!/merci/.test(s));
    });
    await test('liens internes et ressources : aucun lien cassé', async () => {
      const bad = [];
      const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : p.endsWith('.html') && files.push(p); } })(DIST);
      for (const f of files) {
        const h = fs.readFileSync(f, 'utf8');
        for (const m of h.matchAll(/(?:href|src)="(\/[^"#?]*)(?:[?#][^"]*)?"/g)) {
          const u = m[1]; if (u.startsWith('//')) continue;
          const r = await fetch(baseA + u); if (r.status !== 200) bad.push(`${path.relative(DIST, f)} -> ${u} (${r.status})`);
        }
        for (const m of h.matchAll(/href="#([^"]+)"/g)) if (!h.includes(`id="${m[1]}"`)) bad.push(`${path.relative(DIST, f)} -> ancre #${m[1]}`);
        assert.ok(!/href="#"/.test(h), `${f} : lien vide`);
      }
      assert.deepEqual(bad, []);
    });
    await test('ancres des prestations (#id) existent', async () => {
      const h = await (await fetch(baseA + '/nos-prestations/')).text();
      for (const id of ['renovation-interieure', 'menuiserie', 'cuisine-salle-de-bain', 'sols-murs']) assert.match(h, new RegExp(`id="${id}"`));
    });

    console.log('\nServeur et sécurité');
    await test('en-têtes de sécurité', async () => {
      const r = await fetch(baseA + '/');
      assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('x-frame-options'), 'DENY');
      assert.ok(r.headers.get('referrer-policy'));
    });
    await test('404 personnalisée', async () => { const r = await fetch(baseA + '/inconnue/'); assert.equal(r.status, 404); assert.match(await r.text(), /Page introuvable/); });
    await test('/contact redirige vers /contact/', async () => { const r = await fetch(baseA + '/contact', { redirect: 'manual' }); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/contact/'); });
    await test('fichiers cachés et traversée de répertoire bloqués', async () => {
      assert.equal((await fetch(baseA + '/.server-config.json')).status, 404);
      assert.equal((await fetch(baseA + '/..%2f..%2fserver.js')).status, 404);
      assert.equal((await fetch(baseA + '/%2e%2e/server.js')).status, 404);
    });
    await test('compression et cache', async () => {
      const r = await fetch(baseA + '/', { headers: { 'Accept-Encoding': 'gzip' } });
      assert.equal(r.headers.get('content-encoding'), 'gzip');
      const css = (await (await fetch(baseA + '/')).text()).match(/href="(\/css\/style\.css\?v=[0-9a-f]+)"/)[1];
      const c = await fetch(baseA + css); assert.equal(c.status, 200); assert.match(c.headers.get('cache-control'), /immutable/);
      const e = await fetch(baseA + css, { headers: { 'If-None-Match': c.headers.get('etag') } }); assert.equal(e.status, 304);
    });

    console.log('\nFormulaire de devis');
    await test('envoi valide avec photo : e-mail généré, photo reçue', async () => {
      const before = listOutbox().length;
      const r = await post(baseA, form({}, [{ data: PNG, type: 'image/png' }]), '10.1.0.1');
      assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true });
      const out = listOutbox(); assert.equal(out.length, before + 1);
      const dir = path.join(OUTBOX, out[out.length - 1]);
      const msg = JSON.parse(fs.readFileSync(path.join(dir, 'message.json'), 'utf8'));
      assert.equal(msg.replyTo, 'marie@example.org'); assert.match(msg.text, /Marie Dupont/); assert.match(msg.text, /Sols et murs/); assert.match(msg.text, /parquet/);
      assert.ok(fs.readFileSync(path.join(dir, 'photo-1.png')).equals(PNG));
    });
    await test('refus sans consentement', async () => { const r = await post(baseA, form({ consent: null }), '10.1.0.2'); assert.equal(r.status, 400); });
    await test('refus e-mail invalide, téléphone invalide, type de travaux inconnu, description courte', async () => {
      for (const o of [{ email: 'pas-un-email' }, { telephone: 'abc' }, { travaux: 'piscine' }, { description: 'court' }, { nom: '' }]) assert.equal((await post(baseA, form(o), '10.1.0.3')).status, 400, JSON.stringify(o));
    });
    await test('refus fichier non image déguisé en .jpg', async () => {
      const r = await post(baseA, form({}, [{ data: Buffer.from('<?php echo 1; ?>'), type: 'image/jpeg', name: 'x.jpg' }]), '10.1.0.4'); assert.equal(r.status, 400);
    });
    await test('refus de plus de 4 photos', async () => {
      const r = await post(baseA, form({}, Array(5).fill({ data: PNG, type: 'image/png' })), '10.1.0.5'); assert.equal(r.status, 400);
    });
    await test('refus photo > 5 Mo', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(5.5 * 1024 * 1024)]);
      const r = await post(baseA, form({}, [{ data: big, type: 'image/png' }]), '10.1.0.6'); assert.equal(r.status, 400);
    });
    await test('robot (champ piège rempli) : rien n\'est envoyé', async () => {
      const before = listOutbox().length; const r = await post(baseA, form({ website: 'http://spam' }), '10.1.0.7');
      assert.equal(r.status, 200); assert.equal(listOutbox().length, before);
    });
    await test('envoi trop rapide refusé', async () => { assert.equal((await post(baseA, form({ t: '300' }), '10.1.0.8')).status, 400); });
    await test('injection HTML échappée dans l\'e-mail', async () => {
      const r = await post(baseA, form({ nom: 'Test <script>alert(1)</script>' }), '10.1.0.9'); assert.equal(r.status, 200);
    });
    await test('GET /api/devis : 405', async () => { assert.equal((await fetch(baseA + '/api/devis')).status, 405); });
    await test('limitation : 429 après 5 demandes depuis la même IP', async () => {
      const codes = []; for (let i = 0; i < 6; i++) codes.push((await post(baseA, form(), '10.2.0.1')).status);
      assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
    });
    await test('sans configuration d\'envoi : 503 honnête (pas de faux succès)', async () => {
      const r = await post(baseB, form(), '10.3.0.1'); assert.equal(r.status, 503); assert.match((await r.json()).error, /06 25 66 62 63/);
    });
    await test('repli sans JavaScript : redirection vers /merci/', async () => {
      const r = await fetch(baseA + '/api/devis', { method: 'POST', body: form(), redirect: 'manual', headers: { 'X-Forwarded-For': '10.4.0.1' } });
      assert.equal(r.status, 303); assert.equal(r.headers.get('location'), '/merci/');
    });
  } finally {
    sA.kill(); sB.kill();
    fs.rmSync(OUTBOX, { recursive: true, force: true });
  }
  console.log(`\n${passed} test(s) réussi(s), ${failed.length} échec(s).`);
  process.exit(failed.length ? 1 : 0);
})();
