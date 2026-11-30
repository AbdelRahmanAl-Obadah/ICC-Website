import { connectGoogleAnalytics, getTrafficReports } from "./traffic-report.js?v=charts-1";
import { protectAdminPage } from "./admin-guard.js";
import { can, PERMISSIONS } from "../permissions.js";
import { getAuditLogs } from "../firestore.js";
import {
  getActiveMajors, getActiveSubjects, getRequirements,
} from "../public-data.js?v=read-budget-1";

const find = (selector) => document.querySelector(selector);
const lang = () => window.ICC_I18N.getStoredLang();
const tr = (en, ar) => lang() === "ar" ? ar : en;
const num = (value) => new Intl.NumberFormat(lang()).format(value);
const t = (key) => window.ICC_I18N.t(key, lang());
const sectionName = (key) => {
  const entry = PERMISSIONS.find((item) => item.key === key);
  return entry ? t(entry.labelKey) : key;
};

let inventory;
let history;
let historyStatus;
let requestId = 0;
let canReadHistory = false;

function table(headers, rows) {
  const element = document.createElement("table");
  element.className = "admin-table";
  const header = element.createTHead().insertRow();
  for (const label of headers) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = label;
    header.append(cell);
  }
  const body = element.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of row) line.insertCell().textContent = value;
  }
  const wrapper = document.createElement("div");
  wrapper.className = "admin-table-wrap";
  wrapper.append(element);
  return wrapper;
}

function coverage(rows) {
  let files = 0;
  let exams = 0;
  for (const row of rows) {
    if (row.learningResources?.length || row.courseUrl) files++;
    if (row.examUrl || Object.values(row.examResources ?? {}).some((slots) => Array.isArray(slots) && slots.some(Boolean))) exams++;
  }
  return [rows.length, files, exams].map(num);
}

function renderInventory() {
  const mount = find("[data-analytics-inventory]");
  if (!inventory) {
    mount.textContent = t("state_loading");
    return;
  }
  if (inventory.error) {
    mount.textContent = t("state_error_body");
    return;
  }
  const [majors, courses, requirements] = inventory;
  const byMajor = Map.groupBy
    ? Map.groupBy(courses, (row) => row.majorId)
    : courses.reduce((groups, row) => {
        if (!groups.has(row.majorId)) groups.set(row.majorId, []);
        groups.get(row.majorId).push(row);
        return groups;
      }, new Map());
  const rows = [
    [tr("All course placements", "كل سجلات المواد"), ...coverage(courses)],
    ...majors.map((major) => [
      major.name?.[lang()] || major.name?.en || major.code,
      ...coverage(byMajor.get(major.id) || []),
    ]),
    [tr("Free electives", "المواد الحرة"), ...coverage(requirements.filter((row) => row.category === "free-elective"))],
    [tr("University requirements", "متطلبات الجامعة"), ...coverage(requirements.filter((row) => row.category === "university"))],
    [tr("College requirements", "متطلبات الكلية"), ...coverage(requirements.filter((row) => row.category === "college"))],
  ];
  mount.replaceChildren(table([
    tr("Area", "القسم"), tr("Records", "السجلات"), tr("With resources", "مع مصادر"), tr("With exams", "مع امتحانات"),
  ], rows));
}

function increment(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Amman", year: "numeric", month: "2-digit", day: "2-digit",
});

async function loadHistory() {
  const id = ++requestId;
  const days = Number(find("[data-analytics-range]").value);
  const from = days ? new Date(Date.now() - days * 86400000) : null;
  const counts = { total: 0, day: new Map(), section: new Map(), action: new Map() };
  history = null;
  historyStatus = "loading";
  renderHistory();
  try {
    let cursor = null;
    for (;;) {
      const page = await getAuditLogs({ from, cursor, pageSize: 250 });
      if (id !== requestId) return;
      for (const row of page.rows) {
        const date = row.at?.toDate?.();
        if (date) increment(counts.day, dayFormat.format(date));
        increment(counts.section, row.section || row.resource || "—");
        increment(counts.action, row.action || "—");
        counts.total++;
      }
      if (page.exhausted) break;
      cursor = page.cursor;
    }
    history = counts;
    historyStatus = "ready";
  } catch (error) {
    if (id !== requestId) return;
    console.warn("[ICC] Analytics history could not load:", error);
    historyStatus = "error";
  }
  if (id === requestId) renderHistory();
}

function renderHistory() {
  const mount = find("[data-analytics-history]");
  find("[data-analytics-csv]").disabled = !history?.total;
  if (!canReadHistory) {
    mount.textContent = tr("Viewing past activity also requires Audit Logs access.", "عرض النشاط السابق يتطلب صلاحية عرض سجل التدقيق.");
    return;
  }
  if (!history) {
    mount.textContent = t(historyStatus === "error" ? "state_error_body" : "state_loading");
    return;
  }
  const total = document.createElement("p");
  total.textContent = `${tr("Recorded actions", "الإجراءات المسجّلة")} · ${num(history.total)}`;
  const count = tr("Actions", "الإجراءات");
  const ranked = (map, label = (key) => key) =>
    [...map].sort((a, b) => b[1] - a[1]).map(([key, value]) => [label(key), num(value)]);
  const chart = [...history.section]
    .sort((a, b) => b[1] - a[1]).map(([key, value]) => [sectionName(key), value]);
  mount.replaceChildren(total,
    chartBars(chart),
    table([tr("Section", "القسم"), count], ranked(history.section, sectionName)),
    table([tr("Action", "الإجراء"), count], ranked(history.action, (key) => {
      const label = t(`audit_action_${key}`);
      return label.startsWith("audit_action_") ? key : label;
    })),
    table([tr("Day (Amman)", "اليوم (عمّان)"), count], [...history.day].sort().reverse()
      .map(([day, value]) => [day, num(value)])));
}

function exportHistory() {
  if (!history?.total) return;
  const rows = [["group", "label", "actions"]];
  for (const group of ["day", "section", "action"]) {
    for (const [label, count] of history[group]) rows.push([group, label, count]);
  }
  downloadCsv("icc-analytics.csv", rows);
}

function downloadCsv(filename, rows) {
  const csvField = (value) => `"${String(value).replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const blob = new Blob(["\uFEFF", rows.map((row) => row.map(csvField).join(",")).join("\r\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

protectAdminPage("analytics", async (_user, profile) => {
  canReadHistory = can(profile, "audit", "view");
  find("[data-traffic-connect]").addEventListener("click", connectTraffic);
  find("[data-traffic-range]").addEventListener("change", loadTraffic);
  find("[data-traffic-export]").addEventListener("click", exportTraffic);
  document.addEventListener("icc:languagechange", renderTraffic);
  find("[data-analytics-controls]").hidden = !canReadHistory;
  find("[data-analytics-range]").addEventListener("change", loadHistory);
  find("[data-analytics-csv]").addEventListener("click", exportHistory);
  document.addEventListener("icc:languagechange", () => {
    renderInventory();
    renderHistory();
  });
  renderInventory();
  renderHistory();
  if (canReadHistory) void loadHistory();
  try {
    inventory = await Promise.all([getActiveMajors(), getActiveSubjects(), getRequirements()]);
  } catch (error) {
    console.warn("[ICC] Analytics inventory could not load:", error);
    inventory = { error };
  }
  renderInventory();
});

let trafficToken;
let trafficReports;
let trafficRequest;
let trafficState = "idle";

function trafficStatusText() {
  switch (trafficState) {
    case "loading": return t("state_loading");
    case "reconnect": return tr("Reconnect Google Analytics to refresh the reports.", "أعد ربط Google Analytics لتحديث التقارير.");
    case "forbidden": return tr("Google denied report access. Use an account with access to the ICC Analytics property.", "رفض Google قراءة التقارير. استخدم حسابًا لديه صلاحية على خاصية ICC.");
    case "error": return tr("Could not load Google Analytics reports. Try connecting again.", "تعذّر تحميل تقارير Google Analytics. جرّب الربط مرة أخرى.");
    case "empty": return tr("No traffic data was returned for this range.", "ما في بيانات زيارات للفترة المحددة.");
    default: return "";
  }
}

const isoDate = (date) => date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

function chartBars(values) {
  const list = document.createElement("ul");
  list.className = "analytics-bars";
  const max = Math.max(1, ...values.map(([, count]) => count));
  for (const [label, count] of values.slice(0, 8)) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = label;
    const bar = document.createElement("meter");
    bar.max = max;
    bar.value = count;
    bar.setAttribute("aria-hidden", "true");
    const number = document.createElement("strong");
    number.textContent = num(count);
    item.append(name, bar, number);
    list.append(item);
  }
  return list;
}

function trend(values, title) {
  const chart = document.createElement("div");
  chart.className = "analytics-trend";
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", title);
  const max = Math.max(1, ...values.map(([, count]) => count));
  for (const [date, count] of values) {
    const bar = document.createElement("span");
    bar.style.height = `${100 * count / max}%`;
    bar.title = `${date} · ${num(count)}`;
    chart.append(bar);
  }
  const labels = document.createElement("p");
  labels.className = "analytics-trend-label";
  for (const date of [values[0]?.[0], values.at(-1)?.[0]]) {
    const label = document.createElement("span");
    label.textContent = date || "";
    labels.append(label);
  }
  const wrapper = document.createElement("div");
  wrapper.append(chart, labels);
  return wrapper;
}

function reportPanel(title, content, headers, rows) {
  const card = document.createElement("section");
  card.className = "analytics-report";
  const heading = document.createElement("h3");
  heading.textContent = title;
  card.append(heading);
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.textContent = tr("No data for this period.", "ما في بيانات للفترة المحددة.");
    card.append(empty);
    return card;
  }
  if (content) card.append(content);
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = tr("View data table", "عرض جدول البيانات");
  details.append(summary, table(headers, rows));
  card.append(details);
  return card;
}

function renderTraffic() {
  find("[data-traffic-status]").textContent = trafficStatusText();
  find("[data-traffic-export]").disabled = trafficState !== "ready";
  const mount = find("[data-traffic-report]");
  mount.replaceChildren();
  if (trafficState !== "ready") return;
  const { core: [totals, daily, pages, sources, resources], detail } = trafficReports;
  const [countries, browsers, resourcePages, previous, engagement] = detail ?? [];
  const views = tr("Page views", "مشاهدات الصفحات");
  const users = tr("Active users", "المستخدمون النشطون");
  const sessions = tr("Sessions", "الجلسات");
  const day = tr("Date", "التاريخ");
  const eventName = (event) => event === "file_download" ? tr("File download event", "حدث تنزيل ملف")
    : tr("Resource link opened", "فتح رابط ملف");
  const countEvent = (event) => resources.reduce((sum, [, key, count]) => sum + (key === event ? count : 0), 0);
  const kpis = document.createElement("div");
  kpis.className = "analytics-kpis";
  const period = totals[0] ?? [];
  const before = previous?.[0] ?? [];
  const engagementValues = engagement?.[0] ?? [];
  const rateFormat = new Intl.NumberFormat(lang(), { style: "percent", maximumFractionDigits: 1 });
  const cards = [
    [users, period[0], before[0]],
    [sessions, period[1], before[1]],
    [views, period[2], before[2]],
    [tr("Resource link opens", "مرات فتح روابط الملفات"), countEvent("icc_resource_open")],
    [tr("Download events", "أحداث التنزيل"), countEvent("file_download")],
  ];
  if (engagementValues.length) {
    cards.push(
      [tr("Engaged sessions", "الجلسات المتفاعلة"), engagementValues[0]],
      [tr("Engagement rate", "معدل التفاعل"), rateFormat.format(engagementValues[1])],
      [tr("Average session duration", "متوسط مدة الجلسة"), `${num(Math.round(engagementValues[2]))} ${tr("sec", "ث")}`],
    );
  }
  for (const [label, value, prior] of cards) {
    const card = document.createElement("div");
    card.className = "analytics-kpi";
    const title = document.createElement("span");
    title.textContent = label;
    const stat = document.createElement("strong");
    stat.textContent = value == null ? "—" : typeof value === "number" ? num(value) : value;
    card.append(title, stat);
    if (prior > 0 && typeof value === "number") {
      const delta = document.createElement("small");
      delta.textContent = `${rateFormat.format((value - prior) / prior)} ${tr("vs. previous period", "مقارنة بالفترة السابقة")}`;
      card.append(delta);
    }
    kpis.append(card);
  }
  mount.append(kpis);

  const days = daily.map(([date, ...counts]) => [isoDate(date), ...counts]);
  const trendPoints = [...days].reverse().map(([date, , , count]) => [date, count]);
  mount.append(reportPanel(tr("Daily traffic", "الزيارات اليومية"), trend(trendPoints, views),
    [day, users, sessions, views], days.map(([date, ...counts]) => [date, ...counts.map(num)])));
  mount.append(reportPanel(tr("Top pages", "الصفحات الأكثر مشاهدة"), chartBars(pages),
    [tr("Page", "الصفحة"), views], pages.map(([page, count]) => [page, num(count)])));

  const grid = document.createElement("div");
  grid.className = "analytics-report-grid";
  grid.append(reportPanel(tr("Traffic sources and devices", "مصادر الزيارات والأجهزة"),
    chartBars(sources.map(([source, device, count]) => [`${source} · ${device}`, count])),
    [tr("Source", "المصدر"), tr("Device", "الجهاز"), sessions],
    sources.map(([source, device, count]) => [source, device, num(count)])));
  if (detail) {
    for (const [title, label, rows] of [
      [tr("Top countries", "أبرز البلدان"), tr("Country", "البلد"), countries],
      [tr("Browsers", "المتصفحات"), tr("Browser", "المتصفح"), browsers],
    ]) {
      grid.append(reportPanel(title, chartBars(rows), [label, sessions],
        rows.map(([name, count]) => [name, num(count)])));
    }
  }
  mount.append(grid);
  const count = tr("Count", "العدد");
  mount.append(reportPanel(tr("Daily resource activity", "نشاط الملفات يوميًا"), chartBars([
    [eventName("icc_resource_open"), countEvent("icc_resource_open")],
    [eventName("file_download"), countEvent("file_download")],
  ]), [day, tr("Event", "الحدث"), count],
  resources.map(([date, event, number]) => [isoDate(date), eventName(event), num(number)])));
  if (resourcePages) mount.append(reportPanel(tr("Resource activity by page", "نشاط الملفات حسب الصفحة"),
    chartBars(resourcePages.map(([page, event, number]) => [`${page} · ${eventName(event)}`, number])),
    [tr("Page", "الصفحة"), tr("Event", "الحدث"), count],
    resourcePages.map(([page, event, number]) => [page, eventName(event), num(number)])));
  if (!detail) {
    const unavailable = document.createElement("p");
    unavailable.textContent = tr("Some breakdowns could not be loaded.", "تعذّر تحميل بعض التفاصيل.");
    mount.append(unavailable);
  }
}

async function loadTraffic() {
  if (!trafficToken) return;
  trafficRequest?.abort();
  const controller = new AbortController();
  trafficRequest = controller;
  trafficReports = null;
  trafficState = "loading";
  renderTraffic();
  try {
    const result = await getTrafficReports(trafficToken, Number(find("[data-traffic-range]").value), controller.signal);
    if (controller.signal.aborted) return;
    trafficReports = result;
    trafficState = result.core.some((rows) => rows.length) ? "ready" : "empty";
  } catch (error) {
    if (controller.signal.aborted) return;
    if (error.status === 401) trafficToken = null;
    trafficState = error.status === 401 ? "reconnect" : error.status === 403 ? "forbidden" : "error";
  }
  if (trafficRequest === controller) renderTraffic();
}

async function connectTraffic() {
  const button = find("[data-traffic-connect]");
  button.disabled = true;
  trafficToken = null;
  trafficRequest?.abort();
  trafficReports = null;
  trafficState = "loading";
  renderTraffic();
  try {
    trafficToken = await connectGoogleAnalytics();
    await loadTraffic();
  } catch {
    trafficState = "error";
    renderTraffic();
  } finally {
    button.disabled = false;
  }
}

function exportTraffic() {
  if (!trafficReports) return;
  const names = ["totals", "daily", "pages", "sources_and_devices", "resources",
    "countries", "browsers", "resource_pages", "previous_period", "engagement"];
  const fields = [
    ["users", "sessions", "views"], ["date", "users", "sessions", "views"],
    ["page", "views"], ["source", "device", "sessions"], ["date", "event", "count"],
    ["country", "sessions"], ["browser", "sessions"], ["page", "event", "count"],
    ["users", "sessions", "views"], ["engaged_sessions", "engagement_rate", "average_session_seconds"],
  ];
  const rows = [...trafficReports.core, ...(trafficReports.detail ?? [])].flatMap((report, i) =>
    [[names[i], ...fields[i]], ...report.map((row) => [names[i], ...row])]
  );
  downloadCsv("icc-website-analytics.csv", rows);
}
