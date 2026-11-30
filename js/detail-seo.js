export function updateDetailSeo(page, record, name, description) {
  const url = new URL(page, location.href);
  url.searchParams.set("id", record.id);
  const lang = document.documentElement.lang;
  const title = `${name} — ICC | JUST`;
  const summary = (description || (lang === "ar"
    ? `ملفات ${name} ومصادرها الدراسية لطلاب جامعة العلوم والتكنولوجيا الأردنية.`
    : `Study materials and course resources for ${name} at Jordan University of Science and Technology.`))
    .replace(/\s+/g, " ").trim().slice(0, 160);
  document.title = title;
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.append(canonical);
  }
  canonical.href = url.href;
  for (const [attribute, key, value] of [
    ["name", "description", summary],
    ["property", "og:title", title],
    ["property", "og:description", summary],
    ["property", "og:url", url.href],
    ["property", "og:type", "website"],
  ]) {
    let tag = document.querySelector(`meta[${attribute}="${key}"]`);
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute(attribute, key);
      document.head.append(tag);
    }
    tag.content = value;
  }
}
