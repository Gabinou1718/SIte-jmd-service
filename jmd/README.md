# Site JMD Services

Site vitrine de JMD Services (rénovation et aménagement intérieur, Isneauville).
Node.js ≥ 20, **aucune dépendance npm** : rien à installer, rien à mettre à jour.

## Architecture

```
content/    site.json (coordonnées, prestations, légal) · realisations.json · avis.json   ← à modifier
public/     css/ js/ img/                                                                  ← ressources
scripts/build.js   génère dist/ : 9 pages HTML + 404 + robots.txt + sitemap.xml
server.js          sert dist/ (HTTPS, CSP, gzip/brotli, cache) + API POST /api/devis
tests/run.js       32 tests de bout en bout (pages, liens, sécurité, formulaire)
render.yaml        déploiement Render
```

Pages : Accueil, Notre entreprise, Prestations, Réalisations, Avis clients, Contact et devis, Mentions légales, Politique de confidentialité (+ page de confirmation et 404).

Choix techniques : pages statiques (rapides, bon référencement), un seul petit serveur pour le formulaire. Les demandes de devis **ne sont stockées nulle part** : elles partent par e-mail (RGPD simplifié). Pas de cookie, pas de traceur ; la carte Google ne se charge qu'après clic.

## Lancer en local
```
SITE_URL=http://localhost:3000 MAIL_MODE=file npm run dev    # http://localhost:3000
npm run check                                                # build + tests
```
`MAIL_MODE=file` écrit les demandes dans `data/outbox/` (test uniquement).

## Déployer sur Render
1. Mettre le dossier sur GitHub, puis Render > New > Blueprint (le fichier `render.yaml` est lu automatiquement).
2. Variables d'environnement :
   - `SITE_URL` : adresse finale du site, ex. `https://www.votre-domaine.fr` (canonical, sitemap).
   - `RESEND_API_KEY`, `MAIL_FROM`, `CONTACT_TO` : envoi des demandes de devis (voir ci-dessous).
3. Settings > Custom Domains : ajouter le nom de domaine ; Render fournit et renouvelle le certificat HTTPS.
4. Vérifier `/healthz`, envoyer une demande de test depuis le formulaire, déclarer `sitemap.xml` dans Google Search Console.

Le plan `free` de Render met le site en veille : prévoir au minimum `starter` pour un site client.

### E-mail des demandes (Resend)
Créer un compte sur resend.com, vérifier le domaine d'envoi, créer une clé API. `MAIL_FROM` doit utiliser ce domaine vérifié ; `CONTACT_TO` est l'adresse du dirigeant (plusieurs adresses séparées par des virgules). Tant que ces variables sont absentes, le formulaire répond honnêtement « envoi non activé » et invite à téléphoner : il ne simule jamais un succès.

## À faire valider ou fournir avant la mise en ligne
| Sujet | Où |
|---|---|
| 35 ans d'expérience (affiché en accueil et page entreprise) | validation du dirigeant |
| Liste des prestations (reprise telle quelle du cahier des charges) | validation du dirigeant |
| Zone d'intervention « Isneauville, Rouen et alentours » | `content/site.json` > `zone` |
| Informations légales (SIRET, forme juridique, dirigeant, e-mail, médiateur, durée de conservation, registrar) | `content/site.json` > `legal` ; champs surlignés en jaune sur les pages légales ; `npm run build` liste ce qui manque |
| Hébergeur : Render Services, Inc. (coordonnées à vérifier sur render.com) | `content/site.json` > `legal.host` |
| Historique de l'entreprise (page entreprise) | `content/site.json` > `history` (texte libre, vide = non affiché) |
| Photos de réalisations autorisées, avant/après | `content/README.md` |
| Avis clients authentiques, note Google | `content/avis.json` |
| Photo d'accueil (sinon dessin d'architecte) | `public/img/hero.jpg` |
| Logo (le logo actuel est un monogramme typographique provisoire) | à remplacer si l'entreprise en a un |
| Nom de domaine | à acheter, puis `SITE_URL` |

Le site ne contient volontairement **aucune photo, aucun avis, aucune note, aucune certification** inventés : les pages Réalisations et Avis affichent un message sobre tant que rien n'est fourni, et ces blocs disparaissent de l'accueil.

## SEO local
Titres et descriptions uniques par page, données structurées `HomeAndConstructionBusiness` (adresse, téléphone, zone), sitemap, robots.txt, canonical, textes ciblant Isneauville et Rouen. Aucune promesse de position. Pour les photos : fournir des JPEG/WebP déjà compressés (< 300 Ko) avec une description (`alt`).
