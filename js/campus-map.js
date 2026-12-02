import { publicDining,diningAreas } from "./campus-dining-store.js";
import { walkingRoute } from "./campus-walking.js?v=1";
import { defaults, defaultLabels } from "./campus-map-defaults.js";
import { normalizeCampus, mapArtwork, youtubeId, examsWithBaseline } from "./campus-map-config.js";

const diningPending = publicDining();
const published = await Promise.race([
  import("./campus-map-storage.js").then(api=>api.loadCampusRecord()).then(record=>record.published).catch(()=>null),
  new Promise(resolve=>setTimeout(()=>resolve(null),2500)),
]);
const config = normalizeCampus(published);
const diningRows = await diningPending;
const diningPlaces=Object.entries(diningAreas).flatMap(([area,details])=>{
  const matches=diningRows.filter(row=>row.links.some(link=>link.area===area));
  return matches.length?[{...details,id:"dining-"+area,cat:"services",group:"facilities",
    diningArea:area,aliases:matches.flatMap(row=>[row.name,row.keywords])}]:[];
});
(() => {
  const places=[...(config.places || defaults.places),...diningPlaces];
  const finder=examsWithBaseline(config,defaults.exams);
  const labels=Object.fromEntries(Object.entries(defaultLabels).map(([key,base])=>
    [key,base.map((text,i)=>config.labels?.[key]?.[i] || text)]
  ));


  const points = new Map(places.filter(p => p.x !== undefined).map(p => [p.id, p]));
  const entries = places;
  const $ = id => document.getElementById(id);
  const viewport = $("mapViewport");
  const stage = $("mapStage");
  const list = $("mapList");
  const search = $("mapSearch");
  const quickResults = $("mapQuickResults");
  const details = $("mapDetails");
  const status = $("mapStatus");
  const start = $("mapStart");
  const end = $("mapEnd");
  const routeLayer = $("mapRoute");
  if(config.drawing){
    try { $("mapArtwork").replaceChildren(...mapArtwork(config.drawing)); }
    catch(error){ console.warn("[ICC] Campus artwork could not be loaded.",error); }
  }
  $("exam-halls").hidden=config.showExams===false;
  $("mapPlannerCard").hidden=config.showRoute===false;
  const svgNS = "http://www.w3.org/2000/svg";

  const lang = () => document.documentElement.lang === "ar" ? "ar" : "en";
  const t = key => labels[key][lang() === "ar" ? 1 : 0];
  const name = item => item[lang()];
  const codeOf = item => item.officialCode || item.code;
  const groupOf = item => item.group || (/^(Room|Lab) /.test(item.en) ? "rooms" : "buildings");
  const nameWithCode = item => codeOf(item) && !name(item).includes(codeOf(item))
    ? name(item) + " · " + codeOf(item) : name(item);
  const normalize = value => value.toLowerCase().normalize("NFKD")
    .replace(/\p{M}|ـ/gu, "").replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, n => String(n.charCodeAt(0) - 1632))
    .replace(/[^\p{L}\p{N}]/gu, "");
  const pinById = new Map();
  let selected = null;
  let zone = "all";
  let width = 1536;
  let route = null;
  let drag = null;
  // Touch uses the browser's native scrolling. Mouse dragging is an additional way to pan.
  viewport.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 0 || event.target.closest("button")) return;
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("is-dragging");
  });
  viewport.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    viewport.scrollLeft = drag.left + drag.x - event.clientX;
    viewport.scrollTop = drag.top + drag.y - event.clientY;
  });
  viewport.addEventListener("lostpointercapture", () => {
    drag = null;
    viewport.classList.remove("is-dragging");
  });

  function makeButton(text, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.addEventListener("click", action);
    return button;
  }

  function placeAt(entry) {
    return points.get(entry.loc || entry.id);
  }

  const facilityGlyphs = {
    parking:"M8 19V5h5a4 4 0 0 1 0 8H8",
    gate:"M4 19V6h16v13M8 19V9m4 10V9m4 10V9",
    bus:"M5 16V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9zM5 11h14M7 16v3m10-3v3",
    mosque:"M5 19V11h14v8zM5 11l7-6 7 6m-7 8v-4",
    library:"M12 7c-3-2-6-2-9-1v12c3-1 6-1 9 1 3-2 6-2 9-1V6c-3-1-6-1-9 1zm0 0v12",
    health:"M12 5v14M5 12h14",
    hall:"M4 5h16v10H4zM8 19h8m-4-4v4",
    sports:"M4 6h16v12H4zM12 6v12m2-6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
    water:"M3 8q3-3 6 0t6 0 6 0M3 13q3-3 6 0t6 0 6 0M3 18q3-3 6 0t6 0 6 0",
    food:"M6 4v7m3-7v7m-6-7v4a3 3 0 0 0 6 0m-3 3v9m10 0V4c-3 2-4 5-4 8h4",
    office:"M5 19h14M7 19V6h10v13M10 9h4m-4 4h4",
    security:"M12 4l7 3v4c0 4-2 7-7 9-5-2-7-5-7-9V7zM9 12l2 2 4-4"
  };
  const facilityIcons = new Map([
    ["gate",[1,3]],["bus",[2]],["parking",[4,5,6]],["mosque",[7]],["library",[25]],
    ["health",[21]],["hall",[13,14,16,19,35,36]],["sports",[28,29]],
    ["water",[31]],["food",[12,47]],["security",[44,45]]
  ].flatMap(([icon,ids])=>ids.map(id=>["place-"+id,icon])));

  for (const p of points.values()) {
    const button = makeButton(p.code || "", () => select(p, false));
    if (!p.code) {
      const icon = svgItem("svg", {viewBox:"0 0 24 24", "aria-hidden":"true"});
      const iconType = facilityIcons.get(p.id) || "office";
      const shape = facilityGlyphs[iconType];
      button.dataset.icon = iconType;
      icon.append(svgItem("path", {d:shape, fill:"none", stroke:"currentColor","stroke-width":"1.9","stroke-linecap":"round","stroke-linejoin":"round"}));
      button.append(icon);
    }
    button.className = "campus-pin";
    button.dataset.zone = p.cat;
    if (p.code) button.dataset.code = p.code;
    if(p.diningArea){button.dataset.dining="";button.textContent="♨";}
    if (p.hall) button.classList.add("campus-hall-pin");
    else if (p.cat !== "central" && p.id === p.cat + "-" + p.code) button.classList.add("campus-building-pin");
    button.style.left = p.x / 15.36 + "%";
    button.style.top = p.y / 7.69 + "%";
    $("mapPins").append(button);
    pinById.set(p.id, button);
  }

  const zoneViews = {medical:[221,414],central:[750,433],engineering:[1276,423],all:[768,390]};
  function center(x,y) {
    viewport.scrollLeft = x / 1536 * stage.clientWidth - viewport.clientWidth / 2;
    viewport.scrollTop = y / 769 * stage.clientHeight - viewport.clientHeight / 2;
  }

  function setWidth(value, showOverview = false) {
    const x = (viewport.scrollLeft + viewport.clientWidth / 2) * 1536 / stage.clientWidth;
    const y = (viewport.scrollTop + viewport.clientHeight / 2) * 769 / stage.clientHeight;
    const minimum = viewport.clientWidth;
    width = Math.min(2650, Math.max(minimum, value));
    stage.style.setProperty("--map-width", width + "px");
    stage.classList.toggle("is-overview", width < 1250);
    stage.classList.toggle("is-campus-overview", showOverview);
    $("mapOverview").hidden = !showOverview;
    center(x, y);
    $("mapIn").disabled = width === 2650;
    $("mapOut").disabled = width === minimum;
  }

  function resetView() {
    if (zone === "all") setWidth(viewport.clientWidth,true);
    else setWidth(Math.max(1260, Math.min(2100, viewport.clientWidth * 2.9)));
    center(...zoneViews[zone]);
  }

  function reveal(p) {
    if (width < 1400 || stage.classList.contains("is-campus-overview")) setWidth(1536);
    center(p.x,p.y);
  }

  function renderDetails() {
    details.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = selected ? nameWithCode(selected) : t("select");
    details.append(title);
    if (!selected) return;
    const meta = document.createElement("p");
    meta.className = "campus-detail-meta";
    meta.textContent = [t(groupOf(selected)),t(selected.cat),selected.official && t("reference")].filter(Boolean).join(" · ");
    details.append(meta);
    const p = placeAt(selected);
    if (!p) {
      const note = document.createElement("p");
      note.textContent = t("missing");
      details.append(note);
    }
    const actions = document.createElement("div");
    actions.className = "campus-buttons";
    if (p && p.node && config.showRoute!==false) {
      const target = makeButton(t("setEnd"), () => {
        end.value = p.id;
        $("mapPlanner").requestSubmit();
      });
      target.className = "btn";
      const origin = makeButton(t("setStart"), () => {
        start.value = p.id;
        if (end.value) $("mapPlanner").requestSubmit();
        else $("mapEnd").focus();
      });
      origin.className = "btn";
      actions.append(target,origin);
    }
    const links = selected.url ? [selected] : finder.filter(item => item.loc === selected.id);
    for (const item of new Map(links.map(item=>[item.url,item])).values()) {
      const a = document.createElement("a");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = t(item.kind === "video" ? "videoLink" : "mapLink");
      if (links.length > 1) a.textContent += " · " + name(item);
      actions.append(a);
    }
    if (selected.diningArea) {
      const link=document.createElement("a");
      link.href="campus-dining.html?area="+encodeURIComponent(selected.diningArea);
      link.textContent=lang()==="ar"?"المطاعم والمرافق في هذه المنطقة":"Dining and facilities in this area";
      actions.append(link);
    }
    details.append(actions);
  }

  function updateSelection() {
    const id = selected && placeAt(selected)?.id;
    for (const [key, pin] of pinById) pin.setAttribute("aria-pressed", String(key === id));
    for (const button of list.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.id === selected?.id));
    renderDetails();
  }

  function select(entry, move) {
    selected = entry;
    quickResults.hidden = true;
    const p = placeAt(entry);
    if (p && move) {
      reveal(p);
      viewport.scrollIntoView({block:"nearest"});
    } else if (!p && move) {
      details.scrollIntoView({block:"nearest"});
    }
    updateSelection();
    if (move) details.focus({preventScroll:true});
  }

  function renderList() {
    const query = normalize(search.value);
    const group = $("mapKind").value;
    const matches = entries.filter(item =>
      (query || zone === "all" || item.cat === zone || (zone === "central" && item.cat === "services")) &&
      (!query || [codeOf(item) || "", item.ar, item.en, ...(item.aliases || [])].some(value => normalize(value).includes(query)))
    );
    const filtered = matches.filter(item => !group || groupOf(item) === group);
    const ranked = [...matches].sort((a,b) =>
      Number(normalize(codeOf(b) || "") === query) - Number(normalize(codeOf(a) || "") === query) ||
      Number(Boolean(placeAt(b))) - Number(Boolean(placeAt(a)))
    );
    quickResults.replaceChildren(...ranked.slice(0,6).map(item => {
      const li = document.createElement("li");
      li.append(makeButton(nameWithCode(item) + " · " + t(placeAt(item)?.cat || item.cat), () => select(item,true)));
      return li;
    }));
    quickResults.hidden = !query || !ranked.length || document.activeElement !== search;
    const matchIds = new Set(matches.map(item => placeAt(item)?.id));
    for (const [id, pin] of pinById) pin.classList.toggle("is-dimmed", !matchIds.has(id));
    $("mapCount").textContent = filtered.length ? filtered.length + " " + t("count") : t("empty");
    const alphabetical = [...filtered].sort((a,b) => Number(Boolean(placeAt(b)))-Number(Boolean(placeAt(a))) ||
      name(a).localeCompare(name(b),lang(),{numeric:true}));
    list.replaceChildren(...alphabetical.map(item => {
      const li = document.createElement("li");
      const button = makeButton("", () => select(item, true));
      button.className = "campus-entry";
      button.dataset.id = item.id;
      button.setAttribute("aria-pressed", String(item === selected));
      const copy = document.createElement("span");
      copy.className = "campus-entry-copy";
      const title = document.createElement("span");
      title.textContent = name(item);
      const type = document.createElement("small");
      type.textContent = t(groupOf(item)) + " · " + t(item.cat);
      copy.append(title,type);
      button.append(copy);
      if (codeOf(item)) {
        const code = document.createElement("b");
        code.dir = "ltr";
        code.textContent = codeOf(item);
        button.append(code);
      }
      li.append(button);
      return li;
    }));
  }

  function svgItem(tag, attributes) {
    const element = document.createElementNS(svgNS, tag);
    for (const [key,value] of Object.entries(attributes)) element.setAttribute(key,value);
    return element;
  }

  function renderRoute() {
    routeLayer.replaceChildren();
    status.textContent = "";
    if (!route) return;
    const [from,to] = route;
    if (from === to) {
      status.textContent = t("same");
      return;
    }
    const walk=walkingRoute(from,to,lang());
    const ar=lang()==="ar";
    if(!walk){
      status.textContent=ar?"ما في مسار مرسوم بين هالنقطتين.":"No mapped route connects these points.";
      return;
    }
    const line=(color,width)=>svgItem("polyline",{
      points:walk.points.join(" "),stroke:color,"stroke-width":width
    });
    if(walk.points.length>1) routeLayer.append(line("white",14),line("#07559d",8));
    for(const [x,y] of [walk.points[0],walk.points.at(-1)]) {
      routeLayer.append(svgItem("circle",{cx:x,cy:y,r:6,fill:"#07559d",stroke:"#fff","stroke-width":2}));
    }
    status.textContent=walk.points.length===1
      ? (ar?"المبنيان يستخدمان نفس المدخل التقريبي: ":"Both places use the same approximate approach: ")+walk.destination
      : walk.origin+" → "+walk.destination;
    const note=document.createElement("small");
    note.className="campus-walk-note";
    note.textContent=ar?"الخط بين نقاط الوصول تقريبًا. اتّبع اللوحات للمشي من الطريق إلى مدخل المبنى.":"The line connects approximate access points. Follow signs from the road to the building entrance.";
    status.append(note);
  }

  const examSearch = $("examSearch");
  const examKind = $("examKind");
  const examDialog = $("examVideoDialog");
  const examContent = $("examVideoContent");

  function externalLink(url, text) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = text;
    return link;
  }

  function openExamVideo(entry) {
    const videoId = youtubeId(entry.url);
    if (!/^[\w-]{11}$/.test(videoId) || typeof examDialog.showModal !== "function") {
      window.open(entry.url,"_blank","noopener,noreferrer");
      return;
    }
    $("examVideoTitle").textContent = name(entry);
    const player = document.createElement("iframe");
    player.src = "https://www.youtube-nocookie.com/embed/" + videoId;
    player.title = name(entry);
    player.allowFullscreen = true;
    player.referrerPolicy = "strict-origin-when-cross-origin";
    examContent.replaceChildren(player,externalLink(entry.url,t("examYouTube")));
    examDialog.showModal();
  }

  function renderExams() {
    const query = normalize(examSearch.value);
    const matched = finder.filter(item => (!examKind.value || item.kind === examKind.value) &&
      [item.ar,item.en,item.code || "",item.location || "",item.phone || ""].some(value => normalize(value).includes(query)));
    $("examCount").textContent = matched.length ? matched.length + " " + t("count") : t("empty");
    $("examResults").replaceChildren(...matched.map(entry => {
      const card = document.createElement("li");
      const title = document.createElement("strong");
      title.dir = "auto";
      title.textContent = name(entry);
      const category = document.createElement("small");
      category.textContent = t(entry.cat);
      card.append(title,category);
      const facts = document.createElement("dl");
      facts.className = "exam-facts";
      const info = [
        [lang()==="ar" ? "الموقع" : "Location",entry.location],
        [lang()==="ar" ? "السعة" : "Capacity",entry.capacity],
        [lang()==="ar" ? "رقم الهاتف" : "Phone",entry.location ? (entry.phone || "–") : undefined],
      ];
      for(const [label,value] of info){
        if(value===undefined) continue;
        const term=document.createElement("dt");
        const description=document.createElement("dd");
        term.textContent=label;
        description.textContent=String(value);
        description.dir="auto";
        facts.append(term,description);
      }
      if(facts.children.length) card.append(facts);
      const actions=[];
      if(entry.kind==="video") actions.push(makeButton(t("videoLink"),()=>openExamVideo(entry)));
      if(entry.kind==="maps") actions.push(externalLink(entry.url,t("mapLink")));
      const point=entry.location && placeAt(entry);
      if(point) actions.push(makeButton(lang()==="ar" ? "اعرض المبنى على الخريطة" : "Show building on map",()=>select(entry,true)));
      for(const action of actions){action.className="exam-action";card.append(action);}
      return card;
    }));
  }
  examSearch.addEventListener("input",renderExams);
  examKind.addEventListener("change",renderExams);
  examDialog.addEventListener("close",() => examContent.replaceChildren());

  function translate() {
    for (const element of document.querySelectorAll("[data-map-ui]")) element.textContent = t(element.dataset.mapUi);
    viewport.setAttribute("aria-label",t("map"));
    $("mapZones").setAttribute("aria-label",t("zones"));
    $("mapIn").setAttribute("aria-label",t("zoomIn"));
    $("mapOut").setAttribute("aria-label",t("zoomOut"));
    for (const key of ["Medical","Central","Engineering"]) $("map"+key+"Label").textContent = t(key.toLowerCase());
    for (const [id, pin] of pinById) {
      const point = points.get(id);
      pin.title = nameWithCode(point);
      pin.setAttribute("aria-label",nameWithCode(point) + " · " + t(point.cat));
    }
    const options = [...points.values()].filter(p=>p.node).map(p => new Option(nameWithCode(p) + " · " + t(p.cat),p.id));
    const fromValue = start.value || "place-1";
    const toValue = end.value;
    start.replaceChildren(...options);
    end.replaceChildren(new Option(t("chosen"),""),...options.map(item => item.cloneNode(true)));
    if (options.some(option=>option.value===fromValue)) start.value = fromValue;
    end.value = toValue;
    renderList();
    updateSelection();
    renderRoute();
    renderExams();
  }

  $("mapKind").addEventListener("change",renderList);
  search.addEventListener("input", renderList);
  search.addEventListener("focus", renderList);
  search.addEventListener("keydown", event => {
    if (event.key === "Escape") quickResults.hidden = true;
    if (quickResults.hidden) return;
    const first = quickResults.querySelector("button");
    if (event.key === "Enter") {
      event.preventDefault();
      first.click();
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      first.focus();
    }
  });
  document.addEventListener("focusin", event => {
    if (!event.target.closest(".campus-search")) quickResults.hidden = true;
  });
  const zoneButtons = [...$("mapZones").querySelectorAll("button")];
  function selectZone(next) {
    zone = next;
    search.value = "";
    for (const tab of zoneButtons) tab.setAttribute("aria-pressed",String(tab.dataset.zone === zone));
    resetView();
    renderList();
  }
  for (const button of zoneButtons) button.addEventListener("click", () => selectZone(button.dataset.zone));
  for (const button of $("mapOverview").querySelectorAll("button")) {
    button.addEventListener("click", () => {
      selectZone(button.dataset.mapZone);
      viewport.focus({preventScroll:true});
    });
  }
  $("mapOut").addEventListener("click", () => {
    if (zone === "all" && width / 1.25 <= viewport.clientWidth) resetView();
    else setWidth(width / 1.25);
  });
  $("mapIn").addEventListener("click", () => setWidth(Math.max(900,width * 1.25)));
  $("mapFit").addEventListener("click", resetView);
  $("mapPlanner").addEventListener("submit", event => {
    event.preventDefault();
    const from = points.get(start.value);
    const to = points.get(end.value);
    if (!from || !to) return;
    route = [from,to];
    renderRoute();
    selected = to;
    updateSelection();
    const mapWidth = Math.max(860, Math.min(1536, viewport.clientWidth * 1536 / Math.max(350, Math.abs(from.x-to.x) + 145)));
    setWidth(mapWidth);
    center((from.x+to.x)/2,(from.y+to.y)/2);
    viewport.scrollIntoView({block:"nearest"});
  });
  function clearRoute() {
    route = null;
    renderRoute();
  }
  $("mapClear").addEventListener("click", () => {
    end.value = "";
    clearRoute();
  });
  for (const control of [start,end]) control.addEventListener("change",clearRoute);
  document.addEventListener("icc:languagechange", translate);
  translate();
  resetView();
  const area=new URLSearchParams(location.search).get("dining");
  const diningPoint=diningPlaces.find(p=>p.diningArea===area);
  const place=points.get(new URLSearchParams(location.search).get("place"));
  if(diningPoint || place) select(diningPoint || place,true);
})();
