FROM node:22-slim

# Installation de Python 3 et git pour les outils déterministes de malihub-digital/kan
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    git \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Clone du dépôt public malihub-digital/kan (scripts, prompts, données)
RUN git clone --depth 1 https://github.com/malihub-digital/kan.git /app/kan \
  && python3 /app/kan/scripts/build_noms_propres_db.py

# Dépendances Node
COPY package*.json ./
RUN npm install --legacy-peer-deps

# Code source, décompression du dictionnaire et build Astro SSR
COPY . .
RUN gunzip -kf /app/data/dictionary.sqlite.gz && npm run build

ENV HOST=0.0.0.0
ENV PORT=3000
ENV KAN_REPO_DIR=/app/kan
EXPOSE 3000

CMD ["node", "dist/server/entry.mjs"]
