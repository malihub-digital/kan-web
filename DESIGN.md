# DESIGN.md — Kan Web (`kan.malihub.digital`)

## 1. Identité & Ton
- **Produit** : Bac à sable linguistique **Kan (ߞߊ߲)** — traducteur et laboratoire Bamanankan, N'Ko et Français explicite (Malihub Digital).
- **3 adjectifs directeurs** : **Souverain**, **Chaleureux**, **Précis**.
- **Ce que le produit n'est pas** : un clone générique gris/bleu, ni une vitrine surchargée d'animations.

## 2. Tokens visuels (DSML `@malihub/dsml-core`)
- **Fond principal** : `--ml-color-bogolan-kaolin` (`#FBF8F1`)
- **Bordures chaudes** : `--ml-color-bogolan-sable` (`#EFE4D1`)
- **En-tête & accents primaires** : dégradé DSML `--ml-color-green-900` (`#0A3D1C`) → `--ml-color-green-700` (`#085020`) → `--ml-color-indigo-djenne` (`#1E3A8A`)
- **Accent or / N'Ko** : `--ml-color-gold-400` (`#F5C518`) et `--ml-color-bogolan-ocre` (`#D97706`)
- **Texte** : `--ml-color-bogolan-nuit` (`#1C1917`) et `--ml-color-bogolan-suie` (`#292524`)
- **Typographie** : pile système claire pour le latin + *Noto Sans NKo* pour le N'Ko (`dir="rtl"`).

## 3. Composants & Interactions
- Zéro dépendance JS externe, CSS natif léger (optimisé 3G/4G).
- Pilules de sélection directe des 5 langues (1 clic sur desktop, `<select>` compact sur mobile).
- Micro-transitions fonctionnelles uniquement (`prefers-reduced-motion` respecté).

## 4. Garde-fous
- Accessibilité WCAG 2.1 AA (contrastes ≥ 4.5:1, `:focus-visible` explicite, cibles tactiles ≥ 40px).
- Respect strict des couleurs nationales (liseré tricolore Mali) et de la sobriété DSML.
