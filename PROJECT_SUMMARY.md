# Conference Atlas project summary

## Purpose

Conference Atlas turns scattered public conference metadata and materials into a static study browser. The browser supports scanning first and deeper reading second: searchable accepted records, source/asset links, semantic neighborhoods, reviewed concepts, author collaboration, and citation overlap.

## Architecture

```text
official sources -> conference adapter -> normalized records.jsonl
                                           |
                                           v
                                   static artifact build
                                           |
                                           v
                                   GitHub Pages browser
```

There is no backend or database. Vanilla browser modules load a small startup payload, then full type shards and optional advanced artifacts in the background.

## Core data flow

1. A conference adapter snapshots official sources and records provenance.
2. The adapter emits source-independent normalized JSONL.
3. `scripts/build.mjs` validates identity, provenance, type, and affiliation evidence.
4. The build emits the index, startup payload, type shards, and empty extension artifacts.
5. Optional offline pipelines add embeddings/maps, topic concepts, people analytics, and references.

## Important modules

- `docs/site/app.js`: application orchestration and lazy loading.
- `docs/site/browse.js`, `records.js`: filtering, Unicode search, and record presentation.
- `docs/site/map-*.js`: semantic graph surfaces.
- `docs/site/topics-dashboard.mjs`: reviewed concept exploration.
- `docs/site/people-*.mjs`: author/collaboration analysis.
- `docs/site/references.js`: citation-overlap surface.
- `scripts/build.mjs`: normalized static data build.

## Build and verification

```bash
npm run check
npm run configure
npm run build
python3 -m http.server 8000 --directory docs
```

The minimum release gate is a successful build plus manual browser verification of initial load, Korean/English search, filters, a record detail, and official links. Advanced tabs must show either valid artifacts or an explicit unavailable state.

## Known extension points

- official source adapters;
- semantic embedding, projection, and clustering;
- human-reviewed concept artifact;
- affiliation-aware institution views;
- PDF/reference extraction;
- Korean UI copy and topic aliases.

The template intentionally does not generalize source collection prematurely. Each conference's publication platform and access constraints belong in its adapter and inventory.
