import { updateDetailSeo } from "./detail-seo.js";
import { courseGroupKey } from "./course-catalog.js?v=shared-courses-2";
import { getSubjectById, getRequirements, getActiveSubjects, getActiveMajors, FirestoreNotConfiguredError } from "./public-data.js?v=read-budget-1";
import { icon } from "./icons.js";

let subject = null;
let sharedMajors = [];
let libraryCourse;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
}

function safeExternalUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function normalizedCode(value) {
  return String(value ?? "").trim().toLowerCase();
}

function render() {
  if (!subject || !window.ICC_I18N) return;
  const lang = window.ICC_I18N.getStoredLang();
  const t = window.ICC_I18N.t;
  const name = subject.name?.[lang] || subject.name?.en || subject.code || "";
  const text = subject.sharedDescription ?? subject.description;
  const description = text?.[lang] || text?.en || "";
  document.querySelectorAll("[data-subject-name]").forEach((el) => { el.textContent = name; });
  document.querySelectorAll("[data-subject-code]").forEach((el) => { el.textContent = subject.code || ""; });
  const descriptionEl = document.querySelector("[data-subject-description]");
  if (descriptionEl) descriptionEl.textContent = description;
  updateDetailSeo("subject.html", subject, name, description);
  const crumb = document.querySelector("[data-subject-crumb]");
  if (crumb) crumb.textContent = subject.type === "requirement"
    ? t("nav_requirements", lang)
    : t("major_crumb_majors", lang);

  const examLabels = {
    midFinal: ["subject_mid", "subject_final"],
    firstSecondFinal: ["subject_first", "subject_second", "subject_final"],
  };
  const links = examLabels[subject.examType]
    ? subject.examResources?.[subject.examType] ?? (subject.examUrl ? [subject.examUrl] : [])
    : [];
  const resources = (examLabels[subject.examType] || []).flatMap((labelKey, index) => {
    const urls = [...new Set(String(links[index] || "").split(/\r?\n/).map(safeExternalUrl).filter(Boolean))];
    return urls.map((href, i) => {
      const label = t(labelKey, lang) + (urls.length > 1 ? ` ${new Intl.NumberFormat(lang).format(i + 1)}` : "");
      return `<a class="resource-link" href="${escapeHTML(href)}" target="_blank" rel="noopener noreferrer"><span>${escapeHTML(label)}</span>${icon("external-link")}</a>`;
    });
  }).join("");
  const courseUrl = safeExternalUrl(subject.courseUrl);
  const sharedMajorsHTML = sharedMajors.length > 1
    ? `<section class="resource-section subject-shared-majors"><div class="section-head"><h2>${t("subject_shared_majors_title", lang)}</h2><p>${t("subject_shared_majors_desc", lang)}</p></div><div class="resource-grid">${sharedMajors.map((major) => `<a class="resource-link" href="major.html?id=${encodeURIComponent(major.id)}">${escapeHTML(major.name?.[lang] || major.name?.en || major.code || major.id)}</a>`).join("")}</div></section>`
    : "";
  const mount = document.querySelector("[data-subject-mount]");
  if (!mount) return;
  mount.innerHTML = `
    <div class="subject-detail">
      <div class="subject-detail__facts">
        ${subject.creditHours != null ? `<span>${escapeHTML(subject.creditHours)} ${t("credit_hours", lang)}</span>` : ""}
        ${subject.prerequisite?.[lang] || subject.prerequisite?.en ? `<span>${t("prereq_label", lang)}: ${escapeHTML(subject.prerequisite?.[lang] || subject.prerequisite.en)}</span>` : ""}
      </div>
      <section class="resource-section">
        <div class="section-head"><h2>${t("subject_resources_title", lang)}</h2><p>${t("subject_resources_desc", lang)}</p></div>
        <div class="resource-grid">${resources || `<p class="state__body">${t("subject_resources_empty", lang)}</p>`}</div>
      </section>
      ${courseUrl ? `<a class="btn btn--outline" data-course-resource href="${escapeHTML(courseUrl)}" target="_blank" rel="noopener noreferrer">${t("course_link", lang)} ${icon("external-link")}</a>` : ""}
      <section class="resource-section">
        <div class="section-head"><h2>${lang === "ar" ? "مكتبة غراس" : "Ghirass library"}</h2></div>
        ${libraryCourse ? Object.entries(libraryCourse.resources.reduce((groups, entry) => { (groups[entry[0]] ||= []).push(entry); return groups; }, {})).map(([category, entries]) => `<h3>${escapeHTML(category)}</h3><div class="resource-grid">${entries.map(([,label,url]) => `<a class="resource-link" href="${escapeHTML(safeExternalUrl(url))}" target="_blank" rel="noopener noreferrer"><span>${escapeHTML(label)}</span>${icon("external-link")}</a>`).join("")}</div>`).join("") : ""}
        <a class="btn btn--outline" href="resources.html">${lang === "ar" ? "كل المواد التعليمية" : "Browse all resources"}</a>
      </section>
      ${sharedMajorsHTML}
    </div>`;
}

async function init() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  const code = params.get("code")?.trim() || "";
  const isRequirement = params.get("type") === "requirement";
  const mount = document.querySelector("[data-subject-mount]");
  const lang = window.ICC_I18N.getStoredLang();
  if (!id && !code) {
    mount.innerHTML = `<div class="state state--error"><strong>${window.ICC_I18N.t("subject_not_found_title", lang)}</strong><p>${window.ICC_I18N.t("subject_not_found_body", lang)}</p></div>`;
    return;
  }
  try {
    if (isRequirement) {
      subject = (await getRequirements()).find((item) => item.id === id) || null;
      if (subject) subject = { ...subject, type: "requirement" };
    } else {
      let allSubjects = null;
      if (code) {
        allSubjects = await getActiveSubjects();
        subject = allSubjects.find((item) => normalizedCode(item.code) === normalizedCode(code)) || null;
      } else {
        subject = await getSubjectById(id);
      }
      const subjectCode = subject?.code || code;
      if (subject?.active !== false && subjectCode && subject) {
        render();
        try {
          const [subjects, majors] = await Promise.all([allSubjects || getActiveSubjects(), getActiveMajors()]);
          const identity = courseGroupKey(subject);
          const majorIds = new Set(subjects
            .filter((item) => identity ? courseGroupKey(item) === identity : item.id === subject.id)
            .map((item) => item.majorId)
            .filter(Boolean));
          sharedMajors = [...majorIds].map((majorId) => majors.find((major) => major.id === majorId)).filter(Boolean);
        } catch (sharingError) {
          console.warn("[ICC] Could not load shared-major information:", sharingError);
          sharedMajors = [];
        }
      }
    }
    if (!subject || subject.active === false) throw new Error("Subject not found");
    if (Array.isArray(subject.learningResources) &&
        subject.learningResources.some((entry) => entry?.label && safeExternalUrl(entry.url))) {
      libraryCourse = { resources: subject.learningResources
        .filter(entry => entry?.label && safeExternalUrl(entry.url))
        .map(entry => [entry.category || (lang === "ar" ? "موارد" : "Resources"), entry.label, entry.url]) };
      render();
      return;
    }
    render();
    try {
      const response = await fetch("assets/ghirass-resources.json?v=all-drive-files-4");
      if (response.ok) {
        const library = await response.json();
        libraryCourse = library.courses[library.subjects[subject.id]];
        if (libraryCourse) render();
      }
    } catch (error) {
      console.warn("[ICC] Could not load Ghirass resources", error);
    }
  } catch (err) {
    if (!(err instanceof FirestoreNotConfiguredError)) console.error("[ICC] Failed to load subject:", err);
    mount.innerHTML = `<div class="state state--error"><strong>${window.ICC_I18N.t("subject_not_found_title", lang)}</strong><p>${window.ICC_I18N.t("subject_not_found_body", lang)}</p></div>`;
  }
}

document.addEventListener("DOMContentLoaded", init);
document.addEventListener("icc:languagechange", render);
