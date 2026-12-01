const nameLimit = 220;
const textLimit = 1500;
export const zones = ["medical", "central", "engineering", "services"];
export const placeGroups = ["lectureHalls", "faculties", "rooms", "buildings", "facilities"];
const nodes = ["g","w","farw","e","fare","sw","se","nw","ne","top","n","cw","ce","wp","ep","stadium"];
const str = (value, limit = nameLimit) => typeof value === "string" ? value.trim().slice(0,limit) : "";
const idPattern = /^[A-Za-z0-9_-]{1,80}$/;

export function mediaUrl(raw) {
  try {
    const url = new URL(str(raw,2048));
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
export function youtubeId(raw) {
  const safe = mediaUrl(raw);
  if (!safe) return "";
  const url = new URL(safe);
  const id = url.hostname === "youtu.be" ? url.pathname.slice(1) :
    ["youtube.com","www.youtube.com","m.youtube.com"].includes(url.hostname)
      ? (url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1]) : "";
  return /^[\w-]{11}$/.test(id || "") ? id : "";
}

function base(raw) {
  const id = str(raw?.id,80);
  const en = str(raw?.en), ar = str(raw?.ar);
  return idPattern.test(id) && (en || ar) && zones.includes(raw?.cat)
    ? { id, en: en || ar, ar: ar || en, cat:raw.cat } : null;
}
function unique(rows, read, limit) {
  if (!Array.isArray(rows)) return undefined;
  const entries=new Map();
  for(const row of rows.slice(0,limit)){
    const item=read(row);
    if(item&&!entries.has(item.id)) entries.set(item.id,item);
  }
  return [...entries.values()];
}
function place(raw) {
  const item=base(raw);
  if(!item) return null;
  for(const key of ["code","officialCode"]) if(str(raw[key],40)) item[key]=str(raw[key],40);
  if(placeGroups.includes(raw.group)) item.group=raw.group;
  if(raw.official===true) item.official=true;
  if(raw.hall===true) item.hall=true;
  if(Array.isArray(raw.aliases)) item.aliases=raw.aliases.slice(0,15).map(v=>str(v)).filter(Boolean);
  if(Number.isFinite(raw.x)&&Number.isFinite(raw.y)&&raw.x>=0&&raw.x<=1536&&raw.y>=0&&raw.y<=769){
    item.x=raw.x;
    item.y=raw.y;
    if(nodes.includes(raw.node)) item.node=raw.node;
  }
  return item;
}
function exam(raw) {
  const item=base(raw);
  const url=mediaUrl(raw?.url);
  if(!item||!["maps","video","info"].includes(raw.kind)||(raw.kind!=="info"&&!url)||raw.kind==="video"&&!youtubeId(url)) return null;
  item.kind=raw.kind;
  if(raw.kind!=="info") item.url=url;
  if(str(raw.location,350)) item.location=str(raw.location,350);
  if(Number.isInteger(raw.capacity)&&raw.capacity>=0&&raw.capacity<=100000) item.capacity=raw.capacity;
  if(str(raw.phone,40)) item.phone=str(raw.phone,40);
  if(str(raw.code,40)) item.code=str(raw.code,40);
  if(idPattern.test(raw.loc||"")) item.loc=raw.loc;
  return item;
}
export function normalizeCampus(raw={}) {
  raw=raw&&typeof raw==="object"?raw:{};
  const out={};
  if(raw.examTableVersion===1) out.examTableVersion=1;
  const places=unique(raw.places,place,400);
  const exams=unique(raw.exams,exam,300);
  if(places) out.places=places;
  if(exams) out.exams=exams;
  if(raw.labels&&typeof raw.labels==="object"){
    out.labels={};
    for(const [key,pair] of Object.entries(raw.labels).slice(0,100)){
      if(idPattern.test(key)&&Array.isArray(pair)){
        out.labels[key]=[str(pair[0],textLimit),str(pair[1],textLimit)];
      }
    }
  }
  if(typeof raw.showExams==="boolean") out.showExams=raw.showExams;
  if(typeof raw.showRoute==="boolean") out.showRoute=raw.showRoute;
  if(typeof raw.drawing==="string"&&raw.drawing.length<=80000) out.drawing=raw.drawing;
  return out;
}

const svgTags=new Set(["defs","g","rect","circle","ellipse","path","line","polyline","polygon","pattern","text","tspan"]);
const svgAttrs=new Set(["id","class","x","y","x1","x2","y1","y2","cx","cy","r","rx","ry","width","height","d","points",
  "fill","stroke","stroke-width","stroke-dasharray","stroke-linecap","stroke-linejoin","opacity","transform","patternUnits",
  "text-anchor","font-size","font-weight","viewBox","data-building","data-joins","aria-hidden"]);
const reserved=new Set(["mapRoute","mapMedicalLabel","mapCentralLabel","mapEngineeringLabel"]);
export function mapArtwork(markup, documentRoot=document) {
  const source = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">'+markup+"</svg>","image/svg+xml");
  if(source.querySelector("parsererror")) throw new Error("SVG markup is invalid.");
  const ids=new Set();
  function copy(node) {
    if(node.nodeType===3) return documentRoot.createTextNode(node.nodeValue);
    if(node.nodeType===8) return null;
    if(node.nodeType!==1 || !svgTags.has(node.localName)) throw new Error("Unsupported SVG element: "+node.nodeName);
    const result=documentRoot.createElementNS("http://www.w3.org/2000/svg",node.localName);
    for(const a of node.attributes){
      if(!svgAttrs.has(a.name)) throw new Error("Unsupported SVG attribute: "+a.name);
      if(a.name==="id"){
        if(!/^campusArt-[\w-]+$/.test(a.value)||reserved.has(a.value)||ids.has(a.value)) throw new Error("Use unique campusArt- SVG IDs.");
        ids.add(a.value);
      }
      if(/url\s*\(/i.test(a.value)&&!/^url\(#campusArt-[\w-]+\)$/.test(a.value)) throw new Error("External SVG references are unavailable.");
      if(/^(?:fill|stroke)$/.test(a.name)&&!/^(?:#[\da-f]{3,8}|[a-z]+|url\(#campusArt-[\w-]+\))$/i.test(a.value)) throw new Error("Unsupported SVG paint.");
      result.setAttribute(a.name,a.value);
    }
    for(const child of node.childNodes){const value=copy(child);if(value)result.append(value);}
    return result;
  }
  return Array.from(source.documentElement.childNodes,copy).filter(Boolean);
}

export function examsWithBaseline(config,defaults) {
  if(!config.exams) return defaults;
  if(config.examTableVersion===1) return config.exams;
  const records=new Map(config.exams.map(row=>[row.id,row]));
  const imported=defaults.filter(row=>row.location).map(row=>{
    const current=records.get(row.id);
    records.delete(row.id);
    return current ? {...row,...current,cat:row.cat,...(row.loc?{loc:row.loc}:{})} : row;
  });
  return [...imported,...records.values()];
}
