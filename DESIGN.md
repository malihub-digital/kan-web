# DESIGN.md — Portail Kan (`kan.malihub.digital`)

## 1. Identité & Ton
- **Produit** : Portail linguistique **Kan (ߞߊ߲)** — Traducteur, Normes & Règles, Référentiel des noms propres et méthode Français explicite (Malihub Digital).
- **3 adjectifs directeurs** : **Souverain**, **Structuré**, **Lumineux**.
- **Palette** : **Bleu roi** (autorité, clarté, savoir) + **Orange** (chaleur, énergie, mise en valeur des actions et du N'Ko).

## 2. Tokens visuels (DSML `@malihub/dsml-core`)
- **Bleu roi principal** : `#1D4ED8` (`--ml-color-indigo-segoo`), `#1E3A8A` (`--ml-color-indigo-djenne`), `#120F36` (`--ml-color-indigo-900`)
- **Dégradé héro & boutons** : `linear-gradient(135deg, #121E4A 0%, #1E3A8A 52%, #1D4ED8 100%)`
- **Orange accent** : `#EA580C` (action / hover), `#F97316` (accent vif), `#FFF7ED` (surface douce orange), `#FED7AA` (bordure orange)
- **Surfaces** : `#F8FAFC` (fond), `#FFFFFF` (cartes), `#E2E8F0` (bordures)
- **Texte** : `#0F172A` (principal), `#475569` (secondaire)
- **Typographie** : pile système claire + *Noto Sans NKo* pour le N'Ko (`dir="rtl"`).

## 3. Navigation & Architecture
- Barre de navigation fixe en haut : **Accueil**, **Traducteur**, **Normes & Règles**, **Noms propres**, **Français explicite** + bouton **Déconnexion**.
- Accessibilité WCAG 2.1 AA, responsive mobile, zéro dépendance JS superflue.
