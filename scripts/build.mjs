#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function usage() {
  return `Usage: node scripts/build.mjs [options]

Build normalized Conference Atlas records into static GitHub Pages artifacts.

Options:
  --config PATH   Conference configuration (default: config/conference.json)
  --records PATH  Normalized JSONL records (default: data/source/records.jsonl)
  --output PATH   Static artifact directory (default: docs/site/data)
  --help          Show this help`;
}

function parseArguments(argv) {
  const options = {
    config: "config/conference.json",
    records: "data/source/records.jsonl",
    output: "docs/site/data",
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--help") return { ...options, help: true };
    if (!["--config", "--records", "--output"].includes(argument)) {
      throw new Error(`Unknown option: ${argument}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${argument}`);
    options[argument.slice(2)] = value;
    index += 1;
  }
  return options;
}

function absolute(relativeOrAbsolute) {
  return path.isAbsolute(relativeOrAbsolute) ? relativeOrAbsolute : path.join(ROOT, relativeOrAbsolute);
}

function parseJsonLines(text, sourcePath) {
  return text.split(/\r?\n/u).flatMap((line, index) => {
    if (!line.trim()) return [];
    try {
      return [{ row: JSON.parse(line), line: index + 1 }];
    } catch (error) {
      throw new Error(`${sourcePath}:${index + 1}: invalid JSON (${error.message})`);
    }
  });
}

function stringArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  return value ? [String(value)] : [];
}

function validateRecord(record, line) {
  const required = ["id", "type", "title", "sourceType", "sourceUrl", "sourceCheckedAt"];
  for (const key of required) {
    if (!String(record[key] || "").trim()) throw new Error(`records.jsonl:${line}: missing ${key}`);
  }
  for (const key of ["sourceUrl", "pageUrl", "pdfUrl", "projectPageUrl", "openreviewUrl", "doiUrl"]) {
    if (record[key] && !/^https?:\/\//i.test(String(record[key]).trim())) {
      throw new Error(`records.jsonl:${line}: ${key} must be an http(s) URL`);
    }
  }
  if (!["paper", "poster", "workshop"].includes(record.type)) {
    throw new Error(`records.jsonl:${line}: type must be paper, poster, or workshop`);
  }
  if (!Array.isArray(record.authorAffiliations || [])) {
    throw new Error(`records.jsonl:${line}: authorAffiliations must be an array`);
  }
  for (const affiliation of record.authorAffiliations || []) {
    if (!affiliation.author || !affiliation.institution || !affiliation.sourceUrl) {
      throw new Error(`records.jsonl:${line}: affiliation requires author, institution, and sourceUrl`);
    }
  }
}

function normalizedRecord(source) {
  const authors = stringArray(source.authors);
  const categoryTags = stringArray(source.categoryTags || source.category || "Other");
  const hasPdf = Boolean(source.localPdfPath);
  const hasPoster = Boolean(source.localPosterPath);
  const hasSlide = Boolean(source.localSlidePath);
  const bestAsset = source.localPdfPath || source.localSlidePath || source.localPosterPath || "";
  const bestAssetKind = source.localPdfPath ? "pdf" : source.localSlidePath ? "slide" : source.localPosterPath ? "poster" : "";
  return {
    id: String(source.id),
    type: source.type,
    title: String(source.title),
    abstract: String(source.abstract || ""),
    authors: authors.join(", "),
    authorAffiliations: source.authorAffiliations || [],
    searchAliases: stringArray(source.searchAliases),
    group: String(source.group || (source.type === "workshop" ? "Workshop" : "Main Conference")),
    category: categoryTags[0] || "Other",
    categoryTags,
    areaTags: stringArray(source.areaTags),
    domainTags: stringArray(source.domainTags),
    clusterId: source.clusterId ?? null,
    clusterLabel: String(source.clusterLabel || ""),
    embeddingClusterId: source.embeddingClusterId ?? null,
    embeddingClusterKeywords: stringArray(source.embeddingClusterKeywords),
    mapAvailable: Boolean(source.mapAvailable),
    status: String(source.status || "metadata_only"),
    sourceType: String(source.sourceType),
    sourceUrl: String(source.sourceUrl),
    sourceCheckedAt: String(source.sourceCheckedAt),
    failureReason: String(source.failureReason || ""),
    availabilityStatus: String(source.availabilityStatus || (bestAsset ? "downloaded" : "metadata")),
    availabilityLabel: String(source.availabilityLabel || (bestAsset ? "Downloaded" : "Metadata only")),
    pageUrl: String(source.pageUrl || source.sourceUrl),
    doi: String(source.doi || ""),
    doiUrl: String(source.doiUrl || ""),
    openreviewUrl: String(source.openreviewUrl || ""),
    projectPageUrl: String(source.projectPageUrl || ""),
    pdfUrl: String(source.pdfUrl || ""),
    localPdfPath: String(source.localPdfPath || ""),
    localPosterPath: String(source.localPosterPath || ""),
    localSlidePath: String(source.localSlidePath || ""),
    localSupplementalPaths: stringArray(source.localSupplementalPaths),
    bestAsset,
    bestAssetKind,
    hasPdf,
    hasPoster,
    hasSlide,
    decision: String(source.decision || ""),
    presentationType: String(source.presentationType || ""),
    presentationLabels: stringArray(source.presentationLabels),
    session: String(source.session || ""),
    roomName: String(source.roomName || ""),
    startTime: String(source.startTime || ""),
    endTime: String(source.endTime || ""),
    upstream: source.upstream && typeof source.upstream === "object" ? source.upstream : {},
  };
}

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function summary(records) {
  const typeCounts = {};
  const assetCounts = { pdf: 0, poster: 0, slide: 0 };
  const availabilityCounts = { downloaded: 0, blocked: 0, metadata: 0, unavailable: 0 };
  const categories = new Set();
  const groups = { paper: new Set(), poster: new Set(), workshop: new Set() };
  for (const record of records) {
    typeCounts[record.type] = (typeCounts[record.type] || 0) + 1;
    for (const category of record.categoryTags) categories.add(category);
    groups[record.type].add(record.group);
    if (record.hasPdf) assetCounts.pdf += 1;
    if (record.hasPoster) assetCounts.poster += 1;
    if (record.hasSlide) assetCounts.slide += 1;
    availabilityCounts[record.availabilityStatus] = (availabilityCounts[record.availabilityStatus] || 0) + 1;
  }
  return {
    total: records.length,
    typeCounts,
    assetCounts,
    availabilityCounts,
    categories: [...categories].sort(),
    groups: Object.fromEntries(Object.entries(groups).map(([key, values]) => [key, [...values].sort()])),
    embedding: { status: "missing", recordCount: records.length, staleReasons: ["semantic_artifacts_not_built"] },
  };
}

async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function configModule(configuration) {
  const repository = String(configuration.repository || "");
  const cdn = repository ? `https://cdn.jsdelivr.net/gh/${repository}@main/` : "";
  return `export const DATA_URL = "site/data/conference_index.json";
export const DATA_MANIFEST_URL = "site/data/conference_index.manifest.json";
export const MAP_URL = "site/data/conference_map.json";
export const SEARCH_EMBEDDINGS_URL = "site/data/conference_search_embeddings.json";
export const TRENDS_URL = "site/data/conference_trends.json";
export const STUDY_FEATURES_URL = "site/data/conference_study_features.json";
export const RESEARCH_CONCEPTS_URL = "site/data/concepts/conference_concepts.json";
export const PEOPLE_TOPICS_URL = "site/data/analysis/conference_people_topics.json";
export const REFERENCES_MANIFEST_URL = "site/data/references/manifest.json";
export const REFERENCES_INSIGHTS_URL = "site/data/references/insights.json";
export const PAGE_SIZE = 80;
export const REPO_CDN_BASE = ${JSON.stringify(cdn)};
export const LOCAL_ASSET_PREFIX = window.location.pathname.includes("/docs/") ? "../" : "";
export const MATHJAX_RETRY_LIMIT = 40;
export const PDFJS_MODULE_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/+esm";
export const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
export const TRANSFORMERS_JS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0";
`;
}

async function build(options) {
  const configuration = JSON.parse(await readFile(absolute(options.config), "utf8"));
  const sourcePath = absolute(options.records);
  const rows = parseJsonLines(await readFile(sourcePath, "utf8"), sourcePath);
  const seen = new Set();
  const records = rows.map(({ row, line }) => {
    validateRecord(row, line);
    if (seen.has(row.id)) throw new Error(`records.jsonl:${line}: duplicate id ${row.id}`);
    seen.add(row.id);
    return normalizedRecord(row);
  });
  const generatedAt = new Date().toISOString();
  const output = absolute(options.output);
  const corpusSummary = summary(records);
  const index = { generatedAt, records, summary: corpusSummary };
  const indexText = `${JSON.stringify(index, null, 2)}\n`;
  const shardNames = ["paper", "poster", "workshop"];
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, "conference_index.json"), indexText, "utf8");
  await writeJson(path.join(output, "conference_startup.json"), index);
  for (const type of shardNames) {
    await writeJson(path.join(output, "shards", `${type}.json`), {
      generatedAt,
      records: records.filter((record) => record.type === type),
    });
  }
  const manifest = {
    generatedAt,
    indexArtifactFingerprint: sha256(indexText),
    summary: corpusSummary,
    startupUrl: "site/data/conference_startup.json",
    shards: shardNames.map((type) => ({ type, url: `site/data/shards/${type}.json` })),
  };
  await writeJson(path.join(output, "conference_index.manifest.json"), manifest);
  await writeJson(path.join(output, "conference_map.json"), { generatedAt, embeddingSource: {}, model: {}, projection: {}, records: [], clusters: [], embeddingClusters: [], embeddingClusterLevels: [] });
  await writeJson(path.join(output, "conference_search_embeddings.json"), { generatedAt, embeddingSource: {}, model: {}, records: [] });
  await writeJson(path.join(output, "conference_trends.json"), { generatedAt, source: { recordCount: records.length }, trends: [] });
  await writeJson(path.join(output, "conference_study_features.json"), { generatedAt, source: { recordCount: records.length }, records: {}, topics: {}, outliers: [] });
  const emptyConceptFingerprint = sha256("{}");
  await writeJson(path.join(output, "concepts", "conference_concepts.json"), {
    schemaVersion: "conference-atlas-concepts/v1",
    fingerprints: { artifact: emptyConceptFingerprint },
    records: {},
    review: {},
    source: { recordCount: records.length },
    summary: { candidateRecordCount: 0, publishedRecordCount: 0, excludedRecordCount: 0, exclusionCounts: {} },
  });
  await writeJson(path.join(output, "references", "manifest.json"), { generatedAt, source: { recordCount: records.length }, limits: {}, summary: { recordCount: 0 }, records: {}, analysis: {}, errors: [] });
  await writeJson(path.join(output, "references", "insights.json"), { generatedAt, sourceManifestGeneratedAt: generatedAt, summary: {}, recordIndex: {}, bridgePairs: [], communities: [], sharedFoundations: [] });
  await writeFile(path.join(ROOT, "docs", "site", "config.js"), configModule(configuration), "utf8");
  return { records: records.length, output };
}

try {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
  } else {
    const result = await build(options);
    console.log(`Built ${result.records} records into ${path.relative(ROOT, result.output)}`);
  }
} catch (error) {
  console.error(error.message);
  console.error("Run with --help for usage.");
  process.exitCode = 1;
}
