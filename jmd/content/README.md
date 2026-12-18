# Contenus modifiables

- `site.json` : coordonnées, prestations, zone d'intervention, informations légales.
- `realisations.json` : galerie. Vide tant qu'aucune photo autorisée n'est fournie.
- `avis.json` : avis authentiques et note Google. Vide tant que rien n'est validé.

## Ajouter une réalisation
Déposez les photos (JPEG/WebP, idéalement < 300 Ko, 1600 px max) dans `public/img/realisations/`, puis ajoutez une entrée :

```json
{
  "id": "cuisine-exemple",
  "title": "Titre du projet",
  "category": "cuisines",
  "description": "Deux phrases sur le projet.",
  "images": [{ "src": "/img/realisations/cuisine-1.jpg", "alt": "Description de la photo", "width": 1600, "height": 1067 }],
  "before": { "src": "/img/realisations/cuisine-avant.jpg", "alt": "Cuisine avant travaux", "width": 1600, "height": 1067 },
  "after":  { "src": "/img/realisations/cuisine-apres.jpg", "alt": "Cuisine après travaux", "width": 1600, "height": 1067 }
}
```
`category` : cuisines, salles-de-bain, parquets, menuiseries, dressings, renovations-completes.
`before`/`after` sont facultatifs. Seules des photos de chantiers réels de l'entreprise, ou autorisées, doivent être ajoutées.

## Ajouter un avis
```json
{ "items": [{ "author": "Prénom N.", "text": "Texte autorisé par le client.", "date": "2026-11" }] }
```
Pour afficher la note Google : `"google": { "rating": 4.8, "count": 23, "url": "https://…" }` (valeurs réelles uniquement).

## Photo d'accueil
Déposez `public/img/hero.jpg` (ou `hero.webp`, 2000 px de large, < 400 Ko) : elle remplace le dessin d'accueil.
Après chaque modification : `npm run build`.
