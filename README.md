# Conference Atlas Template

Reusable, backend-free conference browser extracted from the ICML Atlas 2026 codebase. It keeps the paper/workshop browser and the extension points for semantic maps, reviewed concepts, author analysis, and references, while moving conference-specific collection into source adapters.

This repository is designed to be used as a GitHub template. It deliberately uses only Node.js built-ins for the initial normalized-data build; no Cookiecutter or package installation is required.

## Start a conference

1. Create a repository from this GitHub template.
2. Edit `config/conference.json`.
3. Replace `data/source/records.jsonl` with normalized official-source records.
4. Run:

   ```bash
   npm run configure
   npm run build
   python3 -m http.server 8000 --directory docs
   ```

5. Open <http://localhost:8000/> and verify search, filters, source links, and record details.

The first build intentionally creates empty semantic/concept/reference artifacts. Populate those advanced artifacts only after the official record set is stable.

## Stable boundary

- `config/conference.json`: conference identity, locale, timezone, repository, and official URL.
- `data/records.schema.json`: normalized public record contract.
- `data/source/records.jsonl`: source-independent records consumed by the static build.
- `adapters/`: conference-specific official-source collectors.
- `scripts/build.mjs`: deterministic normalized-record to static-artifact build.
- `docs/`: GitHub Pages application.

The source adapter is the only piece that should know about Whova, OpenReview, ACM, CVF, a conference virtual site, or another upstream platform.

## Data policy

- Preserve source URLs and retrieval timestamps.
- Snapshot raw upstream responses outside the published site.
- Represent missing assets explicitly; do not drop otherwise valid records.
- Do not infer nationality, ethnicity, gender, or identity from names.
- For Korean-targeted views, use public affiliation/country evidence and retain the evidence URL.
- Keep KST display separate from the source timezone value.

See [the project summary](PROJECT_SUMMARY.md), [the normalized contract](docs/NORMALIZED_RECORD_CONTRACT.md), and [the inventory checklist](docs/DATA_INVENTORY_TEMPLATE.md).
