'use strict';
/**
 * Génère le site statique dans ./dist à partir de ./content et ./public.
 * Aucune dépendance : Node >= 20 uniquement.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PUB = path.join(ROOT, 'public');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const site = readJson('content/site.json');
const reals = readJson('content/realisations.json');
const avis = readJson('content/avis.json');
const SITE_URL = (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000').replace(/\/$/, '');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todos = new Set();
/** Valeur à compléter : affichée en surbrillance tant qu'elle est vide. */
const val = (v, label) => {
  if (v && String(v).trim()) return esc(v);
  todos.add(label);
  return `<span class="todo">[à compléter : ${esc(label)}]</span>`;
};
const addr = site.address;
const addrLine = `${addr.street}, ${addr.postalCode} ${addr.city}`;
const tel = `tel:${site.phoneE164}`;
const years = site.experienceYears;
const catLabel = (id) => (site.galleryCategories.find((c) => c.id === id) || {}).label || id;

/* ---------- Ressources versionnées (cache long) ---------- */
const asset = (p) => {
  const h = crypto.createHash('md5').update(fs.readFileSync(path.join(PUB, p))).digest('hex').slice(0, 8);
  return `/${p}?v=${h}`;
};

/* ---------- Éléments communs ---------- */
const icon = {
  phone: '<svg class="ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
};
const NAV = [
  ['/', 'Accueil', 'accueil'],
  ['/notre-entreprise/', 'Notre entreprise', 'entreprise'],
  ['/nos-prestations/', 'Prestations', 'prestations'],
  ['/nos-realisations/', 'Réalisations', 'realisations'],
  ['/avis-clients/', 'Avis clients', 'avis'],
  ['/contact/', 'Contact', 'contact'],
];

const header = (cur) => `
<a class="skip" href="#contenu">Aller au contenu</a>
<header class="site-header">
  <div class="wrap bar">
    <a class="brand" href="/" aria-label="${esc(site.name)}, accueil"><span class="brand-mark">JMD</span><span class="brand-name">Services</span></a>
    <nav id="menu" class="nav" aria-label="Navigation principale">
      <ul>
        ${NAV.map(([href, label, key]) => `<li><a href="${href}"${cur === key ? ' aria-current="page"' : ''}>${label}</a></li>`).join('\n        ')}
        <li class="nav-cta"><a class="btn btn-primary" href="/contact/#devis">Devis gratuit</a></li>
      </ul>
    </nav>
    <a class="call" href="${tel}" aria-label="Appeler JMD Services au ${esc(site.phone)}">${icon.phone}<span>${esc(site.phone)}</span></a>
    <button class="burger" type="button" aria-expanded="false" aria-controls="menu"><span class="sr">Menu</span><i aria-hidden="true"></i></button>
  </div>
</header>`;

const footer = () => `
<footer class="site-footer">
  <div class="wrap foot">
    <div>
      <p class="foot-brand"><span class="brand-mark">JMD</span> Services</p>
      <p>${esc(site.tagline)}<br>${esc(site.zone)}</p>
    </div>
    <div>
      <h2 class="foot-h">Nous contacter</h2>
      <address>${esc(addr.street)}<br>${esc(addr.postalCode)} ${esc(addr.city)}</address>
      <p><a href="${tel}">${esc(site.phone)}</a></p>
    </div>
    <div>
      <h2 class="foot-h">Le site</h2>
      <ul class="foot-list">
        ${NAV.map(([href, label]) => `<li><a href="${href}">${label}</a></li>`).join('\n        ')}
      </ul>
    </div>
  </div>
  <div class="wrap foot-legal">
    <p>© ${new Date().getFullYear()} ${esc(site.name)}</p>
    <ul>
      <li><a href="/mentions-legales/">Mentions légales</a></li>
      <li><a href="/politique-de-confidentialite/">Politique de confidentialité</a></li>
    </ul>
  </div>
</footer>`;

const jsonLd = () => {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'HomeAndConstructionBusiness',
    name: site.name,
    description: `${site.tagline} à ${addr.city}, près de Rouen.`,
    url: SITE_URL + '/',
    telephone: site.phoneE164,
    address: { '@type': 'PostalAddress', streetAddress: addr.street, postalCode: addr.postalCode, addressLocality: addr.city, addressCountry: 'FR' },
    areaServed: [{ '@type': 'City', name: 'Isneauville' }, { '@type': 'City', name: 'Rouen' }],
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
};

function page({ slug, title, description, body, cur, noindex = false, schema = false, scripts = [] }) {
  const url = SITE_URL + (slug ? `/${slug}/` : '/');
  return `<!doctype html>
<html lang="fr" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${url}">`}
<meta property="og:type" content="website">
<meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta name="theme-color" content="#2a2c2e">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${asset('css/style.css')}">
<script src="/js/init.js"></script>
${schema ? jsonLd() : ''}
</head>
<body>
${header(cur)}
<main id="contenu">
${body}
</main>
${footer()}
<script src="${asset('js/main.js')}" defer></script>
${scripts.map((s) => `<script src="${asset(s)}" defer></script>`).join('\n')}
</body>
</html>
`;
}

/* ---------- Dessin d'accueil : élévation intérieure ---------- */
const heroSvg = `<svg class="draw" viewBox="20 96 600 430" role="img" aria-label="Dessin d'architecte d'un intérieur : fenêtre, porte, placard et parquet" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#cdbba0" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">
  <defs>
    <pattern id="parq" width="40" height="20" patternUnits="userSpaceOnUse"><path d="M0 20L10 0L20 20L30 0L40 20" stroke="#a67c52" stroke-width="1"/></pattern>
  </defs>
  <rect class="fillfade" x="40" y="400" width="560" height="70" fill="url(#parq)" stroke="none"/>
  <rect class="fillfade" x="410" y="168" width="180" height="232" fill="#a67c52" fill-opacity=".14" stroke="none"/>
  <rect class="fillfade" x="281" y="196" width="78" height="204" fill="#a67c52" fill-opacity=".10" stroke="none"/>
  <g class="ln g1"><path d="M40 150H600M40 162H600M40 150V400M600 150V400M40 400H600"/><rect x="40" y="400" width="560" height="70"/></g>
  <g class="ln g2"><path d="M40 382H275V400H40ZM365 382H600V400H365Z"/></g>
  <g class="ln g2"><path d="M70 200H220V320H70ZM78 208H212V312H78ZM145 208V312M78 260H212M62 320H228V328H62Z"/></g>
  <g class="ln g3"><path d="M275 400V190H365V400M281 400V196H359V400M290 208H350V290H290ZM290 304H350V388H290Z"/><circle cx="352" cy="300" r="3.5"/></g>
  <g class="ln g3"><path d="M410 168H590V400H410ZM470 168V400M530 168V400M416 176H464V392H416ZM476 176H524V392H476ZM536 176H584V392H536Z"/><path d="M458 272V302M482 272V302M518 272V302M542 272V302"/></g>
  <g class="dim" stroke-width="1" stroke="#cdbba0" stroke-opacity=".7"><path d="M70 124H220M70 118V130M220 118V130M275 124H365M275 118V130M365 118V130M410 124H590M410 118V130M590 118V130M40 494H600M40 488V500M600 488V500"/></g>
  <g class="txt" fill="#cdbba0" stroke="none" font-family="system-ui, sans-serif" font-size="12" text-anchor="middle"><text x="145" y="112">150</text><text x="320" y="112">90</text><text x="500" y="112">180</text><text x="320" y="518">560 cm</text></g>
</svg>`;

const heroPhoto = ['hero.webp', 'hero.jpg'].find((f) => fs.existsSync(path.join(PUB, 'img', f)));

/* ---------- Blocs réutilisables ---------- */
const ctaBand = (title = 'Parlons de votre projet') => `
<section class="band band-dark">
  <div class="wrap band-in">
    <div>
      <h2>${esc(title)}</h2>
      <p>Décrivez vos travaux, joignez quelques photos : nous revenons vers vous pour un devis gratuit.</p>
    </div>
    <div class="actions">
      <a class="btn btn-primary" href="/contact/#devis">Demander un devis gratuit</a>
      <a class="btn btn-ghost" href="${tel}">${icon.phone}<span>${esc(site.phone)}</span></a>
    </div>
  </div>
</section>`;

const servicesSpec = (withLinks = true) => site.services.map((s) => `
  <article class="svc-row" id="${s.id}">
    <div class="svc-head">
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.intro)}</p>
      ${withLinks ? `<a class="link" href="/contact/?travaux=${s.id}#devis">Demander un devis pour ${esc(s.title.toLowerCase())}</a>` : ''}
    </div>
    <ul class="svc-items">
      ${s.items.map((i) => `<li>${esc(i)}</li>`).join('\n      ')}
    </ul>
  </article>`).join('\n');

const imgTag = (im, cls = '', lazy = true) =>
  `<img${cls ? ` class="${cls}"` : ''} src="${esc(im.src)}" alt="${esc(im.alt || '')}"${im.width ? ` width="${im.width}" height="${im.height}"` : ''}${lazy ? ' loading="lazy" decoding="async"' : ''}>`;

function galleryItem(it, i, all) {
  const thumb = it.after || (it.images && it.images[0]);
  if (!thumb) return '';
  const id = `lb-${esc(it.id || i)}`;
  const pair = it.before && it.after;
  return `
  <li class="g-item" data-cat="${esc(it.category)}">
    <button class="g-open" type="button" data-open="${id}" aria-label="Agrandir : ${esc(it.title)}">
      ${imgTag(thumb)}
      ${pair ? '<span class="g-tag">Avant / après</span>' : ''}
    </button>
    <p class="g-cap"><strong>${esc(it.title)}</strong><span>${esc(catLabel(it.category))}</span></p>
    <dialog class="lb" id="${id}" aria-label="${esc(it.title)}">
      <div class="lb-in">
        <button class="lb-x" type="button" data-close aria-label="Fermer">Fermer</button>
        <h3>${esc(it.title)}</h3>
        <div class="lb-imgs${pair ? ' pair' : ''}">
          ${pair ? `<figure>${imgTag(it.before)}<figcaption>Avant</figcaption></figure><figure>${imgTag(it.after)}<figcaption>Après</figcaption></figure>`
            : (it.images || [thumb]).map((im) => `<figure>${imgTag(im)}</figure>`).join('')}
        </div>
        ${it.description ? `<p>${esc(it.description)}</p>` : ''}
        <div class="lb-nav">
          <button type="button" data-prev>Précédent</button>
          <button type="button" data-next>Suivant</button>
        </div>
      </div>
    </dialog>
  </li>`;
}

const reviewsList = () => avis.items.map((r) => `
  <li class="review">
    <blockquote><p>${esc(r.text)}</p></blockquote>
    <p class="review-by"><strong>${esc(r.author)}</strong>${r.date ? `<span>${esc(r.date)}</span>` : ''}</p>
  </li>`).join('');

const googleBlock = () => {
  const g = avis.google || {};
  if (!g.rating || !g.count) return '';
  return `<p class="g-rating"><strong>${esc(String(g.rating).replace('.', ','))} / 5</strong> sur Google, d'après ${esc(g.count)} avis${g.url ? ` <a class="link" href="${esc(g.url)}" rel="noopener" target="_blank">Voir les avis sur Google</a>` : ''}</p>`;
};

/* ---------- Pages ---------- */
const pages = [];
const add = (p) => pages.push(p);

// ACCUEIL
add({
  slug: '', cur: 'accueil', schema: true,
  title: `${site.name} | Rénovation intérieure à Isneauville, près de Rouen`,
  description: `Entreprise de rénovation et d'aménagement intérieur à Isneauville : ${years} ans d'expérience, cuisine, salle de bain, parquet, menuiserie. Devis gratuit.`,
  body: `
<section class="hero${heroPhoto ? ' hero-photo' : ''}">
  ${heroPhoto ? `<img class="hero-bg" src="/img/${heroPhoto}" alt="" fetchpriority="high" decoding="async">` : ''}
  <div class="wrap hero-in">
    <div class="hero-text">
      <h1>Donnez une nouvelle vie à votre intérieur</h1>
      <p class="lead">${esc(site.name)} rénove et aménage votre habitat à ${esc(addr.city)}, près de Rouen : rénovation complète, menuiserie, cuisine, salle de bain, sols et murs.</p>
      <div class="actions">
        <a class="btn btn-primary" href="/contact/#devis">Demander un devis gratuit</a>
        <a class="btn btn-ghost" href="/nos-realisations/">Découvrir nos réalisations</a>
      </div>
      <p class="hero-fact">${years} ans d'expérience dans le bâtiment, au service de la rénovation intérieure.</p>
    </div>
    ${heroPhoto ? '' : `<div class="hero-art">${heroSvg}</div>`}
  </div>
</section>

<section class="section">
  <div class="wrap split">
    <div>
      <h2>Une entreprise de rénovation à ${esc(addr.city)}</h2>
    </div>
    <div class="prose">
      <p>${esc(site.name)} est spécialisée dans la rénovation et l'aménagement intérieur. Installée à ${esc(addr.city)}, l'entreprise intervient à ${esc(site.zone)}.</p>
      <p>Avec ${years} ans d'expérience dans le bâtiment, elle prend en charge vos travaux de la transformation d'un espace jusqu'aux finitions.</p>
      <p><a class="link" href="/notre-entreprise/">Découvrir l'entreprise</a></p>
    </div>
  </div>
</section>

<section class="section section-alt" aria-labelledby="h-prest">
  <div class="wrap">
    <div class="section-head">
      <h2 id="h-prest">Nos prestations</h2>
      <a class="link" href="/nos-prestations/">Toutes les prestations</a>
    </div>
    <div class="svc">${servicesSpec(false)}</div>
  </div>
</section>

${reals.length ? `
<section class="section" aria-labelledby="h-real">
  <div class="wrap">
    <div class="section-head">
      <h2 id="h-real">Quelques réalisations</h2>
      <a class="link" href="/nos-realisations/">Voir toutes les réalisations</a>
    </div>
    <ul class="gallery gallery-3">${reals.slice(0, 3).map(galleryItem).join('')}</ul>
  </div>
</section>` : ''}

${avis.items.length ? `
<section class="section section-alt" aria-labelledby="h-avis">
  <div class="wrap">
    <div class="section-head">
      <h2 id="h-avis">Ils nous ont fait confiance</h2>
      <a class="link" href="/avis-clients/">Tous les avis</a>
    </div>
    ${googleBlock()}
    <ul class="reviews">${reviewsList()}</ul>
  </div>
</section>` : ''}

<section class="section" aria-labelledby="h-contact">
  <div class="wrap split">
    <div><h2 id="h-contact">Nous trouver</h2></div>
    <div class="prose">
      <address>${esc(site.name)}<br>${esc(addr.street)}<br>${esc(addr.postalCode)} ${esc(addr.city)}</address>
      <p><a class="link" href="${tel}">${esc(site.phone)}</a></p>
      <p><a class="link" href="/contact/">Contact et carte d'accès</a></p>
    </div>
  </div>
</section>
${ctaBand()}`,
});

// NOTRE ENTREPRISE
add({
  slug: 'notre-entreprise', cur: 'entreprise',
  title: `Notre entreprise de rénovation à ${addr.city} | ${site.name}`,
  description: `${site.name}, entreprise de rénovation intérieure à ${addr.city} près de Rouen : ${years} ans d'expérience dans le bâtiment et zone d'intervention.`,
  body: `
<section class="page-head">
  <div class="wrap">
    <h1>Notre entreprise</h1>
    <p class="lead">Rénovation et aménagement intérieur à ${esc(addr.city)}, avec ${years} ans d'expérience dans le bâtiment.</p>
  </div>
</section>

<section class="section">
  <div class="wrap split">
    <div><h2>Un savoir-faire construit dans le bâtiment</h2></div>
    <div class="prose">
      <p>${esc(site.name)} est une entreprise spécialisée dans la rénovation intérieure. Son dirigeant compte ${years} ans d'expérience dans le bâtiment, une expérience mise au service de la transformation et de l'aménagement de votre habitat.</p>
      <p>L'entreprise réalise des travaux de rénovation complète, de menuiserie, de cuisine et de salle de bain, ainsi que de pose et de rénovation de sols et de murs.</p>
      ${site.history ? `<p>${esc(site.history)}</p>` : ''}
    </div>
  </div>
</section>

<section class="section section-alt">
  <div class="wrap split">
    <div><h2>Nos domaines d'intervention</h2></div>
    <div class="prose">
      <ul class="plain">
        ${site.services.map((s) => `<li><a class="link" href="/nos-prestations/#${s.id}">${esc(s.title)}</a></li>`).join('\n        ')}
      </ul>
    </div>
  </div>
</section>

<section class="section">
  <div class="wrap split">
    <div><h2>Ce que vous pouvez attendre de nous</h2></div>
    <div class="prose">
      <ul class="plain">
        <li>Un devis gratuit pour votre projet.</li>
        <li>Un échange direct avec l'entreprise, par téléphone au <a class="link" href="${tel}">${esc(site.phone)}</a> ou par le formulaire de contact.</li>
        <li>Des prestations clairement présentées : nous ne mettons en avant que les travaux que nous réalisons.</li>
      </ul>
    </div>
  </div>
</section>

<section class="section section-alt">
  <div class="wrap split">
    <div><h2>Zone d'intervention</h2></div>
    <div class="prose">
      <p>${esc(site.name)} intervient à ${esc(site.zone)}.</p>
      <p>Votre chantier se situe un peu plus loin ? Précisez-le dans votre demande de devis.</p>
    </div>
  </div>
</section>
${ctaBand()}`,
});

// PRESTATIONS
add({
  slug: 'nos-prestations', cur: 'prestations',
  title: `Prestations de rénovation intérieure à ${addr.city} et Rouen | ${site.name}`,
  description: `Rénovation intérieure, menuiserie, cuisine, salle de bain, pose de parquet et peinture à ${addr.city} et Rouen. Découvrez les prestations de ${site.name}.`,
  body: `
<section class="page-head">
  <div class="wrap">
    <h1>Nos prestations</h1>
    <p class="lead">Rénovation intérieure, menuiserie, cuisine et salle de bain, sols et murs : choisissez la catégorie qui correspond à votre projet.</p>
  </div>
</section>
<section class="section">
  <div class="wrap svc">${servicesSpec(true)}</div>
</section>
${ctaBand('Un projet en tête ?')}`,
});

// RÉALISATIONS
const usedCats = site.galleryCategories.filter((c) => reals.some((r) => r.category === c.id));
add({
  slug: 'nos-realisations', cur: 'realisations', scripts: [],
  title: `Réalisations : cuisines, salles de bain, parquets | ${site.name}`,
  description: `Galerie des réalisations de ${site.name} près de Rouen : cuisines, salles de bain, parquets, menuiseries, dressings et rénovations complètes.`,
  body: `
<section class="page-head">
  <div class="wrap">
    <h1>Nos réalisations</h1>
    <p class="lead">Cuisines, salles de bain, parquets, menuiseries, dressings et rénovations complètes.</p>
  </div>
</section>
<section class="section">
  <div class="wrap">
    ${reals.length ? `
    <div class="filters" role="group" aria-label="Filtrer par catégorie" data-filters hidden>
      <button type="button" data-filter="all" aria-pressed="true">Toutes</button>
      ${usedCats.map((c) => `<button type="button" data-filter="${c.id}" aria-pressed="false">${esc(c.label)}</button>`).join('\n      ')}
    </div>
    <ul class="gallery" data-gallery>${reals.map(galleryItem).join('')}</ul>` : `
    <div class="empty">
      <h2>Les photos de nos chantiers arrivent</h2>
      <p>Nous publions ici uniquement des photos de nos réalisations, avec l'accord de nos clients. La galerie sera bientôt complétée.</p>
      <p>Pour discuter d'un projet similaire au vôtre, contactez-nous.</p>
      <div class="actions">
        <a class="btn btn-dark" href="/contact/#devis">Demander un devis gratuit</a>
        <a class="btn btn-outline" href="${tel}">${icon.phone}<span>${esc(site.phone)}</span></a>
      </div>
    </div>`}
  </div>
</section>
${reals.length ? ctaBand('Votre projet pourrait être le prochain') : ''}`,
});

// AVIS
add({
  slug: 'avis-clients', cur: 'avis',
  title: `Avis clients | ${site.name}, rénovation à ${addr.city}`,
  description: `Les avis et témoignages des clients de ${site.name}, entreprise de rénovation intérieure à ${addr.city} près de Rouen.`,
  body: `
<section class="page-head">
  <div class="wrap">
    <h1>Avis clients</h1>
    <p class="lead">Les témoignages publiés sur cette page sont ceux de clients ayant donné leur accord.</p>
  </div>
</section>
<section class="section">
  <div class="wrap">
    ${googleBlock()}
    ${avis.items.length ? `<ul class="reviews">${reviewsList()}</ul>` : `
    <div class="empty">
      <h2>Aucun avis publié pour le moment</h2>
      <p>Les avis de nos clients seront affichés ici dès qu'ils auront été validés.</p>
      <div class="actions"><a class="btn btn-dark" href="/contact/#devis">Demander un devis gratuit</a></div>
    </div>`}
  </div>
</section>`,
});

// CONTACT
const options = [...site.services.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`), '<option value="autre">Autre / je ne sais pas encore</option>'].join('');
const mapQuery = encodeURIComponent(`${addr.street} ${addr.postalCode} ${addr.city}`);
add({
  slug: 'contact', cur: 'contact', schema: true, scripts: ['js/devis.js'],
  title: `Contact et devis gratuit rénovation à ${addr.city} | ${site.name}`,
  description: `Demandez un devis gratuit à ${site.name}, artisan de la rénovation à ${addr.city} près de Rouen. Téléphone ${site.phone}, formulaire et plan d'accès.`,
  body: `
<section class="page-head">
  <div class="wrap">
    <h1>Contact et demande de devis</h1>
    <p class="lead">Appelez-nous ou décrivez votre projet : nous vous répondons avec un devis gratuit.</p>
  </div>
</section>

<section class="section">
  <div class="wrap contact-grid">
    <aside class="contact-side">
      <h2>Nos coordonnées</h2>
      <address>${esc(site.name)}<br>${esc(addr.street)}<br>${esc(addr.postalCode)} ${esc(addr.city)}</address>
      <p><a class="btn btn-dark" href="${tel}">${icon.phone}<span>Appeler le ${esc(site.phone)}</span></a></p>
      <h2 class="h-sub">Zone d'intervention</h2>
      <p>${esc(site.zone)}.</p>
    </aside>

    <div class="contact-form" id="devis">
      <h2>Demander un devis gratuit</h2>
      <form id="devis-form" action="/api/devis" method="post" enctype="multipart/form-data" novalidate>
        <div class="field"><label for="nom">Nom et prénom</label><input id="nom" name="nom" type="text" autocomplete="name" required minlength="2" maxlength="120"></div>
        <div class="field-row">
          <div class="field"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="200"></div>
          <div class="field"><label for="tel">Téléphone</label><input id="tel" name="telephone" type="tel" autocomplete="tel" required maxlength="25" inputmode="tel"></div>
        </div>
        <div class="field"><label for="travaux">Type de travaux souhaités</label><select id="travaux" name="travaux" required><option value="">Choisir…</option>${options}</select></div>
        <div class="field"><label for="description">Description du projet</label><textarea id="description" name="description" rows="6" required minlength="10" maxlength="4000" aria-describedby="d-help"></textarea><p class="help" id="d-help">Pièces concernées, surface approximative, délais souhaités…</p></div>
        <div class="field"><label for="photos">Photographies (facultatif)</label><input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple aria-describedby="p-help"><p class="help" id="p-help">Jusqu'à 4 photos (JPEG, PNG ou WebP). Elles sont réduites automatiquement avant l'envoi.</p><ul class="file-list" id="file-list" aria-live="polite"></ul></div>
        <div class="hp" aria-hidden="true"><label for="website">Ne pas remplir</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
        <div class="field check"><input id="consent" name="consent" type="checkbox" value="1" required><label for="consent">J'accepte que ces informations soient utilisées par ${esc(site.name)} pour répondre à ma demande de devis. Elles ne sont pas utilisées à d'autres fins. <a class="link" href="/politique-de-confidentialite/">Politique de confidentialité</a></label></div>
        <button class="btn btn-dark btn-block" type="submit" id="submit">Envoyer ma demande de devis</button>
        <p class="status" id="status" role="status" aria-live="polite"></p>
      </form>
    </div>
  </div>
</section>

<section class="section section-alt" aria-labelledby="h-map">
  <div class="wrap">
    <div class="section-head"><h2 id="h-map">Plan d'accès</h2>
      <a class="link" href="https://www.google.com/maps/search/?api=1&amp;query=${mapQuery}" target="_blank" rel="noopener">Ouvrir dans Google Maps</a></div>
    <div class="map" id="map" data-src="https://www.google.com/maps?q=${mapQuery}&amp;output=embed&amp;hl=fr">
      <div class="map-ph">
        <p>${esc(addr.street)}, ${esc(addr.postalCode)} ${esc(addr.city)}</p>
        <button class="btn btn-dark" type="button" id="map-load">Afficher la carte</button>
        <p class="help">La carte est fournie par Google, qui peut déposer des cookies. Elle ne se charge qu'après votre clic.</p>
      </div>
    </div>
  </div>
</section>`,
});

// MERCI (repli sans JavaScript)
add({
  slug: 'merci', cur: '', noindex: true,
  title: `Demande envoyée | ${site.name}`,
  description: 'Votre demande de devis a bien été envoyée.',
  body: `
<section class="page-head"><div class="wrap">
  <h1>Votre demande est envoyée</h1>
  <p class="lead">Merci. Nous vous répondrons dès que possible. Pour une demande urgente, appelez le <a class="link-light" href="${tel}">${esc(site.phone)}</a>.</p>
  <div class="actions"><a class="btn btn-primary" href="/">Retour à l'accueil</a></div>
</div></section>`,
});

// MENTIONS LÉGALES
const L = site.legal;
add({
  slug: 'mentions-legales', cur: '',
  title: `Mentions légales | ${site.name}`,
  description: `Mentions légales du site de ${site.name} : éditeur, hébergeur et propriété intellectuelle.`,
  body: `
<section class="page-head"><div class="wrap"><h1>Mentions légales</h1></div></section>
<section class="section"><div class="wrap legal prose">
  <h2>Éditeur du site</h2>
  <ul class="plain">
    <li>Dénomination : ${val(L.companyName, 'raison sociale')} (nom commercial : ${esc(site.name)})</li>
    <li>Forme juridique : ${val(L.legalForm, 'forme juridique')}</li>
    <li>Capital social : ${val(L.capital, 'capital social, si société')}</li>
    <li>Siège : ${esc(addrLine)}</li>
    <li>SIRET : ${val(L.siret, 'numéro SIRET')}</li>
    <li>RCS / RM : ${val(L.rcs, 'immatriculation RCS ou répertoire des métiers')}</li>
    <li>TVA intracommunautaire : ${val(L.vat, 'numéro de TVA, si applicable')}</li>
    <li>Directeur de la publication : ${val(L.director, 'nom du dirigeant')}</li>
    <li>Téléphone : <a class="link" href="${tel}">${esc(site.phone)}</a></li>
    <li>E-mail : ${val(L.email, 'adresse e-mail de contact')}</li>
  </ul>
  <h2>Hébergeur</h2>
  <ul class="plain">
    <li>${esc(L.host.name)}</li>
    <li>${esc(L.host.address)}</li>
    <li>${esc(L.host.website)}</li>
  </ul>
  <h2>Nom de domaine</h2>
  <p>Enregistré auprès de : ${val(L.domainRegistrar, 'bureau d\'enregistrement du nom de domaine')}.</p>
  <h2>Médiation de la consommation</h2>
  <p>${val(L.mediator, 'nom et coordonnées du médiateur de la consommation')}</p>
  <h2>Propriété intellectuelle</h2>
  <p>Les textes, images et éléments graphiques de ce site sont la propriété de ${esc(site.name)} ou utilisés avec l'autorisation de leurs auteurs. Toute reproduction sans accord préalable est interdite.</p>
  <h2>Responsabilité</h2>
  <p>${esc(site.name)} s'efforce de fournir des informations exactes et à jour, sans pouvoir garantir l'absence d'erreur. Les informations du site ne constituent pas un devis.</p>
  <h2>Données personnelles</h2>
  <p>Le traitement de vos données est décrit dans la <a class="link" href="/politique-de-confidentialite/">politique de confidentialité</a>.</p>
</div></section>`,
});

// CONFIDENTIALITÉ
add({
  slug: 'politique-de-confidentialite', cur: '',
  title: `Politique de confidentialité | ${site.name}`,
  description: `Comment ${site.name} traite les données transmises via le formulaire de demande de devis : finalité, durée, droits.`,
  body: `
<section class="page-head"><div class="wrap"><h1>Politique de confidentialité</h1></div></section>
<section class="section"><div class="wrap legal prose">
  <h2>Responsable du traitement</h2>
  <p>${val(L.companyName, 'raison sociale')} (${esc(site.name)}), ${esc(addrLine)}. Contact : ${val(L.email, 'adresse e-mail de contact')} ou ${esc(site.phone)}.</p>
  <h2>Données collectées</h2>
  <p>Via le formulaire de demande de devis : nom et prénom, adresse e-mail, numéro de téléphone, type de travaux, description du projet et, si vous les joignez, des photographies.</p>
  <h2>Finalité et base légale</h2>
  <p>Ces données servent uniquement à répondre à votre demande de devis et à vous recontacter à ce sujet. Le traitement repose sur votre consentement, que vous donnez en cochant la case du formulaire.</p>
  <h2>Destinataires</h2>
  <p>Les données sont transmises par e-mail à ${esc(site.name)}. Le site n'en conserve aucune copie : elles ne sont pas enregistrées sur le serveur du site. Un prestataire technique d'envoi d'e-mails (${val(process.env.MAIL_PROVIDER_NAME || 'Resend', 'prestataire d\'envoi d\'e-mails, à confirmer')}) intervient comme sous-traitant pour acheminer le message. Vos données ne sont ni vendues ni utilisées à des fins publicitaires.</p>
  <h2>Durée de conservation</h2>
  <p>${val(L.dataRetention, 'durée de conservation des demandes de devis')}</p>
  <h2>Vos droits</h2>
  <p>Vous disposez d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de retrait de votre consentement. Pour les exercer, écrivez à l'adresse indiquée ci-dessus. Vous pouvez aussi saisir la CNIL (<a class="link" href="https://www.cnil.fr" rel="noopener" target="_blank">cnil.fr</a>).</p>
  <h2>Cookies et traceurs</h2>
  <p>Ce site ne dépose aucun cookie de mesure d'audience ni de publicité. La carte Google Maps de la page Contact n'est chargée qu'après votre clic sur « Afficher la carte » : Google peut alors déposer ses propres cookies, soumis à sa politique de confidentialité.</p>
  <h2>Sécurité</h2>
  <p>Le site est servi en HTTPS et le formulaire est protégé contre les envois automatisés.</p>
</div></section>`,
});

/* ---------- Écriture ---------- */
fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(PUB, DIST, { recursive: true });

for (const p of pages) {
  const dir = p.slug ? path.join(DIST, p.slug) : DIST;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), page(p));
}

// 404
fs.writeFileSync(path.join(DIST, '404.html'), page({
  slug: '404', cur: '', noindex: true,
  title: `Page introuvable | ${site.name}`, description: 'Cette page n\'existe pas.',
  body: `<section class="page-head"><div class="wrap"><h1>Page introuvable</h1><p class="lead">Le lien est peut-être erroné ou la page a été déplacée.</p><div class="actions"><a class="btn btn-primary" href="/">Retour à l'accueil</a><a class="btn btn-ghost" href="/contact/">Nous contacter</a></div></div></section>`,
}));

// robots.txt + sitemap.xml
const today = new Date().toISOString().slice(0, 10);
const indexable = pages.filter((p) => !p.noindex);
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /merci/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexable.map((p) => `  <url><loc>${SITE_URL}${p.slug ? `/${p.slug}/` : '/'}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);

// Données utiles au serveur (liste des types de travaux autorisés)
fs.writeFileSync(path.join(DIST, '.server-config.json'), JSON.stringify({
  siteName: site.name,
  travaux: Object.fromEntries([...site.services.map((s) => [s.id, s.title]), ['autre', 'Autre / je ne sais pas encore']]),
}));

console.log(`Site généré dans dist/ : ${pages.length + 1} pages, URL de base ${SITE_URL}`);
if (!process.env.SITE_URL && !process.env.RENDER_EXTERNAL_URL) console.log('! SITE_URL non défini : canonical et sitemap utilisent http://localhost:3000 (définir SITE_URL en production).');
if (todos.size) console.log(`! ${todos.size} information(s) légale(s) à compléter dans content/site.json :\n  - ${[...todos].join('\n  - ')}`);
