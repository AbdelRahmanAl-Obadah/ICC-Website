import { protectAdminPage } from "./admin-guard.js";
import { can } from "../permissions.js";
import { defaults,defaultLabels } from "../campus-map-defaults.js";
import { normalizeCampus,mapArtwork,zones,placeGroups,examsWithBaseline } from "../campus-map-config.js";
import { loadCampusRecord,writeCampus } from "../campus-map-storage.js";

const $=id=>document.getElementById(id);
const ui = {
 title:["Page text","نصوص الصفحة"],showRoute:["Show route planner","إظهار مخطط المسار"],
 showExams:["Show exam halls","إظهار قاعات الامتحانات"],collection:["Collection","القائمة"],
 record:["Entry","العنصر"],places:["Map places","أماكن الخريطة"],exams:["Exam halls","قاعات الامتحانات"],
 add:["Add entry","أضف عنصرًا"],remove:["Remove entry","احذف العنصر"],earlier:["Move up","حرّك للأعلى"],
 later:["Move down","حرّك للأسفل"],drawing:["Advanced map artwork","تعديل رسم الخريطة"],
 drawingHelp:["Edit the SVG drawing on the 1536 × 769 canvas. Marker coordinates are editable separately.","عدّل رسم SVG ضمن مساحة 1536 × 769. إحداثيات العلامات قابلة للتعديل بشكل مستقل."],
 loadDrawing:["Load the original drawing into the editor","حمّل الرسم الأصلي في المحرر"],
 preview:["Preview drawing","عاين الرسم"],blank:["Untitled","بدون اسم"],draft:["Draft saved.","حُفظت المسودة."],
 live:["Published.","تم النشر."],denied:["Editing requires the Website Content edit and publish permissions.","التعديل يتطلب صلاحيتي التعديل والنشر في محتوى الموقع."],
 invalid:["Check both names and the URL or coordinates of each edited entry.","تحقّق من الاسمين والرابط أو الإحداثيات لكل عنصر عدّلته."],
 en:["English name","الاسم بالإنجليزية"],ar:["Arabic name","الاسم بالعربية"],code:["Code","الرمز"],
 cat:["Zone","المنطقة"],group:["Place type","نوع المكان"],x:["Map X (0–1536)","إحداثي X (0–1536)"],
 y:["Map Y (0–769)","إحداثي Y (0–769)"],aliases:["Search aliases, separated by commas","أسماء البحث البديلة، مفصولة بفاصلة"],
 node:["Route access point","نقطة الاتصال بالمسار"],kind:["Link type","نوع الرابط"],url:["HTTPS link","رابط HTTPS"],
 location:["Location","الموقع"],capacity:["Capacity","السعة"],phone:["Phone","رقم الهاتف"],info:["Details only","تفاصيل فقط"],
 loc:["Linked place","المكان المرتبط"],officialCode:["Official code","الرمز الرسمي"],
 official:["Show official-map badge","إظهار علامة الخريطة الرسمية"],hall:["Compact hall marker","علامة مدرج صغيرة"],
 none:["None","بدون"],saving:["Saving…","جارٍ الحفظ…"],
};
const lang=()=>document.documentElement.lang==="ar"?1:0;
const t=(key)=>(ui[key]||defaultLabels[key]||[key,key])[lang()];
const msg=(value)=>document.querySelector("[data-campus-message]").textContent=value;
const panels=["places","exams"];
const editor=document.querySelector("[data-campus-editor]");
const controls=Object.fromEntries(["Label","LabelEn","LabelAr","ShowRoute","ShowExams","Collection","Record","Add","Remove","Earlier","Later","RecordFields","Drawing","CopyDrawing","DrawingCheck","DrawingPreview"].map(k=>[k,$("campus"+k)]));
const routeNodes=["g","w","farw","e","fare","sw","se","nw","ne","top","n","cw","ce","wp","ep","stadium"];
const routeNames={g:["Main entrance","المدخل الرئيسي"],wp:["Medical buildings","المباني الطبية"],ep:["Engineering buildings","المباني الهندسية"],e:["Bus terminal road","طريق مجمع الباصات"],cw:["Teaching halls road","طريق مجمع القاعات"],ce:["Central campus east","وسط الحرم شرقًا"]};
let state,revision=0,editable=false,saving=false,dirty=false,editVersion=0;

function opt(label,value){return new Option(label,value);}
function collection(){return state[controls.Collection.value];}
function selectedIndex(){return collection().findIndex(row=>row.id===controls.Record.value);}
function setStatus(){dirty=true;editVersion+=1;}
window.addEventListener("beforeunload",event=>{if(dirty){event.preventDefault();event.returnValue="";}});
function editField(row,key,{type="text",choices,limits}={}){
  const label=document.createElement("label");
  const text=document.createElement("span");
  text.textContent=t(key);
  const input=document.createElement(choices?"select":"input");
  if(choices) input.append(...choices.map(([value,name])=>opt(name,value)));
  else input.type=type;
  if(limits){input.min=limits[0];input.max=limits[1];input.step="any";}
  if(type==="checkbox") input.checked=Boolean(row[key]);
  else input.value=key==="aliases"?(row[key]||[]).join(", "):row[key]??"";
  if(key==="ar") input.dir="rtl";
  input.disabled=!editable;
  input.addEventListener("input",()=>{
    row[key]=type==="checkbox"?input.checked:
       type==="number"?(input.value===""?null:input.valueAsNumber):
       key==="aliases"?input.value.split(/[,،]/).map(v=>v.trim()).filter(Boolean):input.value;
    setStatus();
    if(key==="en"||key==="ar"||key==="code") {
      const option=Array.from(controls.Record.options).find(item=>item.value===row.id);
      if(option) option.textContent=recordLabel(row);
    }
  });
  label.append(text,input);
  return label;
}
function renderDetails(){
  const row=collection()[selectedIndex()];
  const kind=controls.Collection.value;
  controls.Remove.disabled=controls.Earlier.disabled=controls.Later.disabled=!row||!editable;
  if(!row){controls.RecordFields.replaceChildren();return;}
  const base=["en","ar","code"].map(k=>editField(row,k));
  base.push(editField(row,"cat",{choices:zones.map(z=>[z,t(z)])}));
  if(kind==="exams"){
    base.push(editField(row,"kind",{choices:[["video",t("examVideos")],["maps",t("examMaps")],["info",t("info")]]}),
      editField(row,"url",{type:"url"}),editField(row,"location"),editField(row,"capacity",{type:"number",limits:[0,100000]}),editField(row,"phone"),editField(row,"loc",{choices:[["",t("none")],...state.places.map(p=>[p.id,p[lang()?"ar":"en"]||p.id])]}));
  } else {
    base.push(editField(row,"group",{choices:[["",t("none")],...placeGroups.map(g=>[g,t(g)])]}),
      editField(row,"x",{type:"number",limits:[0,1536]}),editField(row,"y",{type:"number",limits:[0,769]}),
      editField(row,"node",{choices:[["",t("none")],...routeNodes.map(n=>[n,routeNames[n]?.[lang()]||n])]}),
      editField(row,"aliases"),editField(row,"officialCode"),
      editField(row,"official",{type:"checkbox"}),editField(row,"hall",{type:"checkbox"}));
  }
  controls.RecordFields.replaceChildren(...base);
}
function recordLabel(row){return [row.code,row[lang()?"ar":"en"]||t("blank")].filter(Boolean).join(" · ");}
function renderRecords(keep){
  controls.Record.replaceChildren(...collection().map(p=>opt(recordLabel(p),p.id)));
  if(keep&&collection().some(p=>p.id===keep)) controls.Record.value=keep;
  renderDetails();
}
function renderLanguage(){
  const keep=controls.Label.value;
  for(const element of document.querySelectorAll("[data-campus-ui]")) element.textContent=t(element.dataset.campusUi);
  controls.Label.replaceChildren(...Object.keys(defaultLabels).map(key=>opt(defaultLabels[key][lang()],key)));
  if(keep) controls.Label.value=keep;
  renderLabel();
  renderRecords(controls.Record.value);
}
function renderLabel(){
  const pair=state.labels[controls.Label.value]||defaultLabels[controls.Label.value];
  [controls.LabelEn.value,controls.LabelAr.value]=pair;
}
function act(delta){
  const rows=collection(),index=selectedIndex(),to=index+delta;
  if(index<0||to<0||to>=rows.length) return;
  const [row]=rows.splice(index,1);
  rows.splice(to,0,row);
  setStatus();
  renderRecords(row.id);
}
function values(){
  const input={...state,examTableVersion:1,drawing:controls.Drawing.value.trim(),showRoute:controls.ShowRoute.checked,showExams:controls.ShowExams.checked};
  if(input.drawing) mapArtwork(input.drawing);
  const normalized=normalizeCampus(input);
  if(input.drawing&&!normalized.drawing) throw new Error("SVG is too large.");
  if(panels.some(key=>normalized[key]?.length!==input[key].length) ||
    input.places.some(p=>(p.x!=null||p.y!=null)&&!(Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1536&&p.y>=0&&p.y<=769))){
    throw new Error(t("invalid"));
  }
  return normalized;
}
async function save(publish){
  if(!editable||saving) return;
  saving=true;
  try{
    const value=values();
    const saveVersion=editVersion;
    msg(t("saving"));
    revision=await writeCampus(value,{publish,revision});
    dirty=editVersion!==saveVersion;
    msg(t(publish?"live":"draft"));
  }catch(error){msg(error.message);}
  finally{saving=false;}
}
function preview(){
  try{
    controls.DrawingPreview.replaceChildren(...mapArtwork(controls.Drawing.value));
    controls.DrawingPreview.hidden=false;
  }catch(error){msg(error.message);}
}
function wire(){
  controls.Label.addEventListener("change",renderLabel);
  for(const field of [controls.LabelEn,controls.LabelAr]) field.addEventListener("input",()=>{
    state.labels[controls.Label.value]=[controls.LabelEn.value,controls.LabelAr.value];
    setStatus();
  });
  for(const field of [controls.ShowRoute,controls.ShowExams,controls.Drawing]) field.addEventListener("input",setStatus);
  controls.Collection.addEventListener("change",()=>renderRecords());
  controls.Record.addEventListener("change",renderDetails);
  controls.Add.addEventListener("click",()=>{
    const row={id:"campus-"+crypto.randomUUID(),en:"",ar:"",cat:"central"};
    if(controls.Collection.value==="exams") row.kind="info";
    collection().push(row);
    setStatus();
    renderRecords(row.id);
    controls.RecordFields.querySelector("input")?.focus();
  });
  controls.Remove.addEventListener("click",()=>{
    const index=selectedIndex();
    if(index<0) return;
    collection().splice(index,1);
    setStatus();
    renderRecords(collection()[Math.min(index,collection().length-1)]?.id);
  });
  controls.Earlier.addEventListener("click",()=>act(-1));
  controls.Later.addEventListener("click",()=>act(1));
  controls.DrawingCheck.addEventListener("click",preview);
  controls.CopyDrawing.addEventListener("click",async()=>{
    try{
      const response=await fetch("../campus-map.html");
      if(!response.ok) throw new Error("Campus map artwork is unavailable.");
      const html=new DOMParser().parseFromString(await response.text(),"text/html");
      const drawing=html.getElementById("mapArtwork").innerHTML;
      const names=[...html.querySelectorAll("#mapArtwork [id]")].map(node=>node.id);
      controls.Drawing.value=names.reduce((markup,id)=>markup.replaceAll('id="'+id+'"','id="campusArt-'+id+'"').replaceAll("url(#"+id+")","url(#campusArt-"+id+")"),drawing);
      setStatus();
      preview();
    }catch(error){msg(error.message);}
  });
  $("campusSave").addEventListener("click",()=>save(false));
  $("campusPublish").addEventListener("click",()=>save(true));
  document.addEventListener("icc:languagechange",renderLanguage);
}

document.addEventListener("DOMContentLoaded",()=>{
  protectAdminPage("content",async(_user,profile)=>{
    try{
      const config=await loadCampusRecord();
      revision=config.revision||0;
      const saved=normalizeCampus(config.draft||config.published);
      state={places:structuredClone(saved.places||defaults.places),exams:structuredClone(examsWithBaseline(saved,defaults.exams)),labels:saved.labels||{}};
      editable=can(profile,"content","edit")&&can(profile,"content","publish");
      controls.ShowRoute.checked=saved.showRoute!==false;
      controls.ShowExams.checked=saved.showExams!==false;
      controls.Drawing.value=saved.drawing||"";
      wire();
      renderLanguage();
      if(!editable){
        for(const node of [...editor.querySelectorAll("input,textarea,button") ,$("campusSave"),$("campusPublish")]) node.disabled=true;
        msg(t("denied"));
      }
    }catch(error){editor.querySelectorAll("input,select,textarea,button").forEach(el=>el.disabled=true);msg(error.message);}
  });
});
