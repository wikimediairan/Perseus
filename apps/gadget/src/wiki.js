export const TARGETS = { fa: "persian", tg: "tajik" };

export function sourceWikiFromHost(hostname) {
  const match = /^([a-z0-9-]+)\.(?:m\.)?wikipedia\.org$/i.exec(hostname);
  if (!match || ["fa", "tg", "www"].includes(match[1].toLowerCase())) {
    return null;
  }
  return `${match[1].toLowerCase()}wiki`;
}

function normalizeTitle(title) {
  return String(title || "")
    .replace(/_/g, " ")
    .trim()
    .toLowerCase();
}

export function sameSource(job, wiki, title, pageId) {
  if (!job?.source || job.source.wiki !== wiki) return false;
  if (pageId > 0 && job.source.pageId > 0) {
    return job.source.pageId === pageId;
  }
  return normalizeTitle(job.source.title) === normalizeTitle(title);
}

export function safeEquivalentUrl(raw, target) {
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && url.hostname === `${target}.wikipedia.org`)
      return url.href;
  } catch (_) {}
  return null;
}
