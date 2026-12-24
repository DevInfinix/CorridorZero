#!/usr/bin/env node
/**
 * Keyless Wikimedia Commons / Wikipedia pageimages fetcher for hospital photos.
 * Usage:
 *   bun scripts/fetch-hospital-images.mjs                # dry-run preview
 *   bun scripts/fetch-hospital-images.mjs --write        # download & update manifest
 *   bun scripts/fetch-hospital-images.mjs --only nair-mumbai-central --write
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DEFAULT_PACK = "data/city-packs/mumbai.json";
const DEFAULT_MANIFEST = "apps/web/public/stitch/manifest.json";
const DEFAULT_OUT_DIR = "apps/web/public/stitch";
const USER_AGENT =
  "CorridorZero-ImageFetcher/1.0 (https://corridorzero.thesamstudios.in)";

const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function parseArgs(argv) {
  const args = {
    pack: DEFAULT_PACK,
    manifest: DEFAULT_MANIFEST,
    outDir: DEFAULT_OUT_DIR,
    only: null,
    write: false,
    force: false,
    width: 1280,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--write") {
      args.write = true;
    } else if (token === "--force") {
      args.force = true;
    } else if (token === "--pack") {
      args.pack = argv[++i];
    } else if (token === "--manifest") {
      args.manifest = argv[++i];
    } else if (token === "--out-dir") {
      args.outDir = argv[++i];
    } else if (token === "--width") {
      args.width = Number(argv[++i]) || 1280;
    } else if (token === "--only") {
      args.only = new Set(
        (argv[++i] ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    }
  }
  return args;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    return null;
  }
  return res.json();
}

async function findWikipediaImage(query, width) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrlimit: "3",
    prop: "pageimages",
    piprop: "thumbnail|name",
    pithumbsize: String(width),
    format: "json",
    origin: "*",
  });
  const data = await fetchJson(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`,
  );
  const pages = Object.values(data?.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99),
  );
  for (const page of pages) {
    const url = page?.thumbnail?.source;
    if (url && typeof url === "string") {
      return {
        provider: "wikipedia-pageimages",
        title: page.title ?? query,
        url,
        width: page.thumbnail.width ?? null,
        height: page.thumbnail.height ?? null,
      };
    }
  }
  return null;
}

async function findCommonsImage(query, width) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: "3",
    prop: "imageinfo",
    iiprop: "url|mime|size",
    iiurlwidth: String(width),
    format: "json",
    origin: "*",
  });
  const data = await fetchJson(
    `https://commons.wikimedia.org/w/api.php?${params.toString()}`,
  );
  const pages = Object.values(data?.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99),
  );
  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info || !(info.mime in EXT_BY_MIME)) {
      continue;
    }
    const url = info.thumburl ?? info.url;
    if (url && typeof url === "string") {
      return {
        provider: "wikimedia-commons",
        title: page.title ?? query,
        url,
        width: info.thumbwidth ?? info.width ?? null,
        height: info.thumbheight ?? info.height ?? null,
      };
    }
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const pack = JSON.parse(await readFile(args.pack, "utf8"));
  const manifest = JSON.parse(await readFile(args.manifest, "utf8"));
  const city = pack.city ?? pack.name ?? "Mumbai";

  const targets = (pack.hospitals ?? []).filter((h) => {
    if (args.only && !args.only.has(h.id)) {
      return false;
    }
    if (!args.force && manifest.hospitals?.[h.id]) {
      return false;
    }
    return true;
  });

  if (targets.length === 0) {
    console.log("No unmapped hospitals to fetch.");
    return;
  }

  if (args.write) {
    await mkdir(args.outDir, { recursive: true });
  }

  let updated = 0;
  for (const hospital of targets) {
    const query = `${hospital.name} ${city}`;
    const hit =
      (await findWikipediaImage(query, args.width)) ??
      (await findCommonsImage(query, args.width));
    if (!hit) {
      console.log(`[miss] ${hospital.id} (${query})`);
      continue;
    }

    if (!args.write) {
      console.log(`[dry-run] ${hospital.id} -> ${hit.provider}: ${hit.url}`);
      continue;
    }

    const imgRes = await fetch(hit.url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
    if (!imgRes.ok) {
      console.log(`[error] ${hospital.id}: HTTP ${imgRes.status}`);
      continue;
    }
    const contentType = (imgRes.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const ext = EXT_BY_MIME[contentType];
    if (!ext) {
      console.log(`[skip] ${hospital.id}: unsupported mime ${contentType}`);
      continue;
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length === 0) {
      continue;
    }

    const fileName = `hospital-${hospital.id}.${ext}`;
    const outPath = path.join(args.outDir, fileName);
    await writeFile(outPath, buf);

    const publicPath = `/stitch/${fileName}`;
    manifest.hospitals[hospital.id] = publicPath;
    manifest.files[publicPath] = {
      bytes: buf.length,
      width: hit.width,
      height: hit.height,
      sha256: createHash("sha256").update(buf).digest("hex").slice(0, 16),
      format: ext === "jpg" ? "jpeg" : ext,
      provider: hit.provider,
      sourceTitle: hit.title,
    };
    updated += 1;
    console.log(`[saved] ${hospital.id} -> ${publicPath} (${buf.length}B)`);
  }

  if (args.write && updated > 0) {
    await writeFile(
      args.manifest,
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );
    console.log(`Updated ${args.manifest} with ${updated} new image(s).`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
