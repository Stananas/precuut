# MVP Specification — Precuuter

> Clone open-source auto-hébergé de Precut.  
> Ce document décrit le périmètre MVP réel du projet.

---

## 1. Stack Technique

| Couche | Technologie |
|---|---|
| **Frontend** | React 19 + Vite 6, TailwindCSS v4, TipTap (bloc editor), @dnd-kit (drag & drop), React Router v8 |
| **Backend** | Elysia.js sur Bun (TypeScript) |
| **Base de données** | SQLite via Drizzle ORM (et drizzle-kit pour les migrations) |
| **IA** | Table `conversations` préparée (provider `ollama` par défaut, support OpenAI/Anthropic prévu) — provider configurable, clé BYOK ou Ollama local |

> **Écart avec l'ancien MVP** : Drizzle ORM remplace Prisma ; TailwindCSS v4 (pas v3) ; React 19 ; `@dnd-kit` pour le drag & drop.

---

## 2. Fonctionnalités Implémentées (MVP)

### A. Gestion de projets
- Créer, renommer, lister et supprimer des projets
- Persistance SQLite locale

### B. Éditeur de script par blocs
- Éditeur TipTap avec un bloc par paragraphe
- Contenu sauvegardé automatiquement (debounce 400 ms)
- Timeline visuelle avec curseur/règle temporelle
- Ajout / suppression de blocs

### C. Système de tags
- Tags supportés : `#WideShot`, `#B-Roll`, `#CloseUp`, `#Voiceover`, `#SFX`, `#Music`, `#Interview`, `#Montage`
- Sélecteur de tags par bloc
- Tags exportés en keywords FCPXML

### D. Import et gestion des médias
- Upload de fichiers (video/audio/image) via drag & drop ou sélecteur
- Ingestion par chemin dossier serveur
- Suppression de médias
- Métadonnées (nom, chemin, durée, type) stockées en base

### E. Liaison média ↔ paragraphe (drag & drop)
- Glisser-déposer un média sur un bloc de script
- Dialogue de sélection des timecodes in/out pour les images
- Association stockée : `Paragraph ID ↔ Media File Path + In/Out Points`

### F. Export NLE (FCPXML)
- Bouton d'export dans l'en-tête du projet
- Génération d'un fichier **FCPXML v1.8** standard
- Chaque bloc lié devient un `asset-clip` dans la timeline
- Conversion automatique des images aux formats supportés (WebP → PNG, etc.)
- Blocs sans média deviennent des `gap`
- Timeline calculée et exportée séquentiellement

### G. Thème clair / sombre
- Bascule via `ThemeToggle` dans l'UI

---

## 3. Structure du Projet

```text
precuuter/
├── src/                     # Backend
│   ├── index.ts             # Entry point Elysia
│   ├── db/
│   │   ├── index.ts         # Connexion SQLite
│   │   └── schema.ts        # Schéma Drizzle (projects, paragraphs, media_clips, paragraph_media, conversations)
│   ├── routes/
│   │   ├── projects.ts      # CRUD projets
│   │   ├── paragraphs.ts    # CRUD paragraphes
│   │   ├── media.ts         # Upload, ingestion, CRUD médias
│   │   └── export.ts        # Génération FCPXML
│   └── utils/
│       └── media.ts         # Helpers (ffprobe, etc.)
├── frontend-src/            # Frontend React/Vite
│   ├── src/
│   │   ├── components/
│   │   │   ├── Editor.tsx        # Éditeur par blocs + timeline
│   │   │   ├── MediaPanel.tsx    # Panneau médias (upload, ingest, drag)
│   │   │   ├── TimecodeSelector.tsx  # Dialogue timecodes
│   │   │   └── ui/              # primitives (button, card, input, dialog, badge)
│   │   ├── App.tsx              # Routes + layout principal
│   │   ├── api.ts               # Client API
│   │   ├── types.ts             # Types TS
│   │   └── theme.tsx            # Contexte thème
│   └── vite.config.ts
├── data/                    # Base SQLite + cache d'export
├── drizzle.config.ts
└── package.json
```

> **Écart avec l'ancien MVP** : `frontend-src/` au lieu de `frontend/` ; pas de dossier `prisma/` (Drizzle) ; `data/` pour la DB et le cache.

---

## 4. Prochaines Étapes (Post-MVP)

- Assistant IA (conversations) — l'UI et les routes sont à construire, la table `conversations` existe déjà
- Export XML (FCPXML only pour l'instant, XML simple à ajouter)
- Améliorations éditeur (slash commands, toolbar AI)
- Drag & drop réordonnancement des blocs
