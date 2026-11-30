import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  GoogleAuthProvider, browserPopupRedirectResolver, inMemoryPersistence,
  initializeAuth, signInWithPopup, signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig } from "../firebase-config.js";

const property = "properties/553989002";
const domain = "icc-admins.web.app";
let reportAuth;

export async function connectGoogleAnalytics() {
  if (!reportAuth) {
    const reportApp = initializeApp(firebaseConfig, "analytics-reports");
    reportAuth = initializeAuth(reportApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  }
  const provider = new GoogleAuthProvider();
  provider.addScope("https://www.googleapis.com/auth/analytics.readonly");
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await signInWithPopup(reportAuth, provider);
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  await signOut(reportAuth);
  if (!token) throw new Error("Google did not return a reporting token.");
  return token;
}

export async function getTrafficReports(token, days, signal) {
  if (![7, 30, 90, 365].includes(days)) throw new RangeError("Unsupported reporting period");
  const dateRanges = [{ startDate: `${days - 1}daysAgo`, endDate: "today" }];
  const metrics = (...names) => names.map((name) => ({ name }));
  const dimensions = metrics;
  const website = { filter: { fieldName: "hostName", stringFilter: { value: domain } } };
  const resources = { andGroup: { expressions: [
    website,
    { filter: { fieldName: "eventName", inListFilter: { values: ["icc_resource_open", "file_download"] } } },
  ] } };
  const order = (metricName) => [{ metric: { metricName }, desc: true }];
  const requests = [
    { metrics: metrics("activeUsers", "sessions", "screenPageViews") },
    { dimensions: dimensions("date"), metrics: metrics("activeUsers", "sessions", "screenPageViews"),
      orderBys: [{ dimension: { dimensionName: "date" }, desc: true }], limit: "365" },
    { dimensions: dimensions("pagePathPlusQueryString"), metrics: metrics("screenPageViews"),
      orderBys: order("screenPageViews"), limit: "50" },
    { dimensions: dimensions("sessionSource", "deviceCategory"), metrics: metrics("sessions"),
      orderBys: order("sessions"), limit: "50" },
    { dimensions: dimensions("date", "eventName"), metrics: metrics("eventCount"),
      orderBys: [{ dimension: { dimensionName: "date" }, desc: true }],
      dimensionFilter: resources, limit: "730" },
  ].map((request) => ({ dateRanges, dimensionFilter: website, ...request }));

  const extras = [
    { dimensions: dimensions("country"), metrics: metrics("sessions"), orderBys: order("sessions"), limit: "25" },
    { dimensions: dimensions("browser"), metrics: metrics("sessions"), orderBys: order("sessions"), limit: "25" },
    { dimensions: dimensions("pagePathPlusQueryString", "eventName"), metrics: metrics("eventCount"),
      dimensionFilter: resources, orderBys: order("eventCount"), limit: "50" },
    { metrics: metrics("activeUsers", "sessions", "screenPageViews"),
      dateRanges: [{ startDate: `${days * 2 - 1}daysAgo`, endDate: `${days}daysAgo` }] },
    { metrics: metrics("engagedSessions", "engagementRate", "averageSessionDuration") },
  ].map((request) => ({ dateRanges, dimensionFilter: website, ...request }));

  const fetchBatch = async (batch) => {
    const response = await fetch(`https://analyticsdata.googleapis.com/v1beta/${property}:batchRunReports`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ requests: batch }),
      signal,
    });
    if (!response.ok) {
      const error = new Error("Google Analytics reports unavailable.");
      error.status = response.status;
      throw error;
    }
    return (await response.json()).reports.map((report) => (report.rows || []).map((row) =>
      [...(row.dimensionValues || []).map((item) => item.value), ...row.metricValues.map((item) => Number(item.value))]
    ));
  };

  const core = await fetchBatch(requests);
  const detail = await fetchBatch(extras).catch((error) => {
    if (signal?.aborted || error.status === 401 || error.status === 403) throw error;
    return null;
  });
  return { core, detail };
}
