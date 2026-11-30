/**
 * subjects.js
 * -----------------------------------------------------------------------
 * PHASE 3A: renders the semester/subject tree on major.html from real
 * Firestore data (semesters + subjects collections, filtered by
 * majorId). No demo curriculum data lives here anymore.
 *
 * Called by majors.js once it knows which major id is in the URL:
 *   window.ICC_SUBJECTS.init(majorId)      — first load
 *   window.ICC_SUBJECTS.rerender(majorId)  — on language change
 *
 * Semesters are grouped by yearNumber, then ordered by semesterNumber /
 * displayOrder. A major can have any number of years/semesters — nothing
 * here assumes a fixed count.
 * ------------------------------------------------------------------------
 */

import { getSemestersForMajor, getSubjectsForMajor, FirestoreNotConfiguredError } from "./public-data.js?v=read-budget-1";
import { icon } from "./icons.js";

// Cache of the last successfully loaded semesters/subjects so a language
// switch can re-render instantly without refetching Firestore.
let lastMajorId = null;
let lastSemesters = null;
let lastSubjects = null;

function stateHTML(kind, lang, { title, body } = {}) {
  const t = window.ICC_I18N.t;
  const icon = kind === "error" ? "⚠" : kind === "empty" ? "—" : "…";
  return `
    <div class="state state--${kind}" role="${kind === "error" ? "alert" : "status"}">
      <div class="state__icon">${icon}</div>
      <strong>${title ?? t(`state_${kind}_title`, lang)}</strong>
      <p>${body ?? t(`state_${kind}_body`, lang)}</p>
    </div>
  `;
}

function loadingHTML(lang) {
  const t = window.ICC_I18N.t;
  return `<div class="state state--loading" role="status"><div class="state__icon">…</div><p>${t(
    "state_loading",
    lang
  )}</p></div>`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[char]);
}

function subjectCardHTML(subject, lang) {
  const t = window.ICC_I18N.t;
  const name = subject.name?.[lang] || subject.name?.en || subject.code || "";
  const prereq = subject.prerequisite?.[lang] || subject.prerequisite?.en || "";
  const text = subject.sharedDescription ?? subject.description;
  const description = text?.[lang] || text?.en || "";
  const subjectUrl = `subject.html?id=${encodeURIComponent(subject.id)}`;
  const detailsLink = `<a class="subject-card__link icon-text" href="${subjectUrl}">${t(
    "subject_view_details",
    lang
  )}${icon("arrow-right")}</a>`;
  return `
    <div class="subject-card" role="link" tabindex="0" data-subject-href="${subjectUrl}">
      <div class="subject-card__top">
        <div>
          ${subject.code ? `<div class="subject-card__code">${escapeHTML(subject.code)}</div>` : ""}
          <div class="subject-card__name">${escapeHTML(name)}</div>
        </div>
      </div>
      <div class="subject-card__meta">
        ${subject.creditHours != null ? `<span>${escapeHTML(subject.creditHours)} ${t("credit_hours", lang)}</span>` : ""}
        <span>${prereq ? `${t("prereq_label", lang)}: ${escapeHTML(prereq)}` : "—"}</span>
      </div>
      ${description ? `<p class="subject-card__desc">${escapeHTML(description)}</p>` : ""}
      ${detailsLink}
    </div>
  `;
}

/** Group a flat semesters[] + subjects[] pair into year → semester → subjects. */
function groupByYear(semesters, subjects) {
  const bySemesterId = new Map();
  subjects.forEach((subject) => {
    const list = bySemesterId.get(subject.semesterId) || [];
    list.push(subject);
    bySemesterId.set(subject.semesterId, list);
  });

  const terms = new Map();
  for (const semester of semesters) {
    const key = JSON.stringify([semester.yearNumber, semester.semesterNumber ?? semester.id]);
    const subjectsInSemester = bySemesterId.get(semester.id) || [];
    if (!subjectsInSemester.length) continue;
    if (!terms.has(key)) terms.set(key, { ...semester, subjects: [] });
    terms.get(key).subjects.push(...subjectsInSemester);
  }

  const yearMap = new Map();
  terms.forEach((semester) => {
    const termSubjects = semester.subjects.sort(
      (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
    );
    if (!termSubjects.length) return;
    const duplicateKeys = new Set(termSubjects.filter((subject) => /-SLOT-/i.test(subject.code || ""))
      .map((subject) => JSON.stringify([subject.name?.en, subject.name?.ar, subject.creditHours])));
    const seen = new Set();
    const uniqueSubjects = termSubjects.filter((subject) => {
      const nameKey = JSON.stringify([subject.name?.en, subject.name?.ar, subject.creditHours]);
      if (/-POOL-/i.test(subject.code || "") && duplicateKeys.has(nameKey)) return false;
      if (!subject.code) return true;
      const key = JSON.stringify([subject.code, nameKey, subject.specializationId, subject.academicYearId]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const yearNumber = semester.yearNumber ?? 0;
    const yearGroup = yearMap.get(yearNumber) || { yearNumber, semesters: [] };
    yearGroup.semesters.push({
      ...semester,
      subjects: uniqueSubjects,
    });
    yearMap.set(yearNumber, yearGroup);
  });

  return Array.from(yearMap.values())
    .sort((a, b) => a.yearNumber - b.yearNumber)
    .map((yearGroup) => ({
      ...yearGroup,
      semesters: yearGroup.semesters.sort(
        (a, b) => (a.semesterNumber ?? 0) - (b.semesterNumber ?? 0) || (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
      ),
    }));
}

function renderFromCache() {
  const mount = document.querySelector("[data-semester-plan]");
  if (!mount) return;

  const lang = window.ICC_I18N.getStoredLang();
  const t = window.ICC_I18N.t;

  if (!lastSemesters || !lastSemesters.length) {
    mount.innerHTML = stateHTML("empty", lang, {
      title: t("years_empty_title", lang),
      body: t("years_empty_body", lang),
    });
    return;
  }

  const planNumber = (semester) => Number(semester.id.match(/_p([23])_/i)?.[1] || 1);
  const populatedIds = new Set((lastSubjects || []).map((subject) => subject.semesterId));
  const plans = [...new Set(lastSemesters.filter((semester) => populatedIds.has(semester.id)).map(planNumber))]
    .sort((a, b) => a - b);
  if (!plans.length) {
    mount.innerHTML = stateHTML("empty", lang, {
      title: t("years_empty_title", lang),
      body: t("years_empty_body", lang),
    });
    return;
  }
  // Computer Engineering's base plan is the only version covering year five.
  const preferredPlan = plans.includes(3) && !lastSemesters.some((term) => term.yearNumber >= 5 && planNumber(term) === 1)
    ? 3
    : plans[0];
  const terms = lastSemesters.filter((term) => planNumber(term) === preferredPlan);
  // The CS third version omits Year 3 / Semester 2. The corresponding
  // 12-credit term in its second version fills the gap.
  if (preferredPlan === 3 && terms.some((term) => term.id === "cs_p3_y3_s1") &&
      !terms.some((term) => term.yearNumber === 3 && term.semesterNumber === 2 && populatedIds.has(term.id))) {
    const missingTerm = lastSemesters.find((term) => term.id === "cs_p2_y3_s2");
    if (missingTerm) terms.push(missingTerm);
  }
  const years = groupByYear(terms, lastSubjects || []);
  const number = new Intl.NumberFormat(lang);

  mount.innerHTML = years
    .map(
      (yearBlock) => `
      <section class="year-block">
        <div class="year-block__head"><h2>${t("year_label", lang)} ${number.format(yearBlock.yearNumber)}</h2></div>
        ${yearBlock.semesters
          .map((sem) => {
            const termLabels = lang === "ar" ? ["الفصل الأول", "الفصل الثاني", "الفصل الصيفي"] :
              ["First semester", "Second semester", "Summer semester"];
            const semesterLabel = termLabels[sem.semesterNumber - 1] || sem.name?.[lang] || sem.name?.en || `${t("semester_label", lang)} ${sem.semesterNumber ?? ""}`;
            const semesterCredits = sem.subjects.reduce((total, subject) => total + (Number(subject.creditHours) || 0), 0);
            return `
          <div class="semester">
            <div class="semester__head">
              <span>${semesterLabel}</span>
              <span class="tag">${number.format(semesterCredits)} ${lang === "ar" ? "ساعة مدرجة" : "listed credits"}</span>
            </div>
            <div class="subject-grid">
              ${
                sem.subjects.length
                  ? sem.subjects.map((s) => subjectCardHTML(s, lang)).join("")
                  : `<p class="subject-card__desc">${t("subjects_empty_body", lang)}</p>`
              }
            </div>
          </div>
        `;
          })
          .join("")}
      </section>
    `
    )
    .join("");

  mount.querySelectorAll("[data-subject-href]").forEach((card) => {
    const open = () => { window.location.href = card.dataset.subjectHref; };
    card.addEventListener("click", (event) => {
      if (!event.target.closest("a")) open();
    });
    card.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.target.closest("a")) {
        event.preventDefault();
        open();
      }
    });
  });
}

async function loadAndRender(majorId) {
  const mount = document.querySelector("[data-semester-plan]");
  if (!mount) return;

  const lang = window.ICC_I18N.getStoredLang();

  if (!majorId) {
    lastMajorId = null;
    lastSemesters = [];
    lastSubjects = [];
    renderFromCache();
    return;
  }

  mount.innerHTML = loadingHTML(lang);

  try {
    const [semesters, subjects] = await Promise.all([
      getSemestersForMajor(majorId),
      getSubjectsForMajor(majorId),
    ]);
    lastMajorId = majorId;
    lastSemesters = semesters;
    lastSubjects = subjects;
    renderFromCache();
  } catch (err) {
    console.error("[ICC] Failed to load semester plan:", err);
    if (err instanceof FirestoreNotConfiguredError) {
      lastMajorId = majorId;
      lastSemesters = [];
      lastSubjects = [];
      renderFromCache();
    } else {
      mount.innerHTML = stateHTML("error", lang);
    }
  }
}

function init(majorId) {
  return loadAndRender(majorId);
}

function rerender(majorId) {
  // If we're re-rendering for the same major we already have cached data
  // for, just redraw with the new language instead of refetching.
  if (majorId && majorId === lastMajorId) {
    renderFromCache();
    return Promise.resolve();
  }
  return loadAndRender(majorId ?? lastMajorId);
}

window.ICC_SUBJECTS = { init, rerender };
