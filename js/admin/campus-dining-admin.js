import { protectAdminPage } from "./admin-guard.js";
import { can } from "../permissions.js";
import { diningDefaults } from "../campus-dining-data.js";
import { categories,diningAreas,loadDiningRecord,saveDining,validateDining,withTextMenus } from "../campus-dining-store.js";
const $=id=>document.getElementById(id);
const chooser=$("diningEntry"),editor=$("diningEditor"),message=$("diningStatus");
let rows,revision=0,working=false;
const fields=["id","name","category","keywords","label","notes","links","images","menu"];
const arrays=new Set(["notes","links","images","menu"]);
function display(key){
 editor.replaceChildren();
 const entry=rows.find(row=>row.id===key);
 if(!entry)return;
 for(const name of fields){
  const label=document.createElement("label");
  label.textContent={id:"ID",name:"الاسم / Name",category:"الفئة / Category",keywords:"كلمات البحث / Keywords",
    label:"التصنيف الأصلي / Source label",notes:"تفاصيل ودوام / Notes",links:"روابط المواقع والتواصل / Links",
    images:"صور المنيو / Menu images",menu:"أصناف وأسعار / Menu items"}[name];
  const input=document.createElement(name==="category"?"select":arrays.has(name)?"textarea":"input");
  input.name=name;
  if(name==="category")input.append(...categories.map(c=>new Option(c,c)));
  if(arrays.has(name)){input.rows=5;input.dir="auto";}
  input.value=arrays.has(name)?JSON.stringify(entry[name],null,2):entry[name];
  input.dataset.entry=key;
  label.append(input);editor.append(label);
 }
}
function collect(){
 if(!editor.elements.length)return;
 const original=editor.elements[0].dataset.entry;
 const index=rows.findIndex(row=>row.id===original);
 if(index<0)return;
 const record={};
 for(const field of editor.elements)record[field.name]=arrays.has(field.name)?JSON.parse(field.value):field.value.trim();
 if(rows.some((r,i)=>i!==index&&r.id===record.id))throw Error("Duplicate ID.");
 rows[index]=record;
 return record.id;
}
function choose(key){
 chooser.replaceChildren(...rows.map(row=>new Option(row.name,row.id)));
 if(key)chooser.value=key;
 display(chooser.value);
}
async function save(publish){
 if(working)return;
 working=true;
 try{
  const id=collect();
  validateDining(rows);
  revision=await saveDining(rows,revision,publish);
  choose(id);
  message.textContent=publish?"تم النشر / Published":"حُفظت المسودة / Draft saved";
 }catch(error){message.textContent=error.message;}
 finally{working=false;}
}
document.addEventListener("DOMContentLoaded",()=>protectAdminPage("content",async(_user,profile)=>{
 try{
  const record=await loadDiningRecord();
  const saved=record.draft||record.published;
  rows=structuredClone(saved?withTextMenus(validateDining(saved),record.draft?record.draftMenuVersion:record.publishedMenuVersion):diningDefaults);
  revision=record.revision||0;
  choose();
  $("diningAreas").textContent=Object.keys(diningAreas).join(", ");
  if(!can(profile,"content","edit")||!can(profile,"content","publish")){
   $("diningAdmin").querySelectorAll("input,select,textarea,button").forEach(el=>el.disabled=true);return;
  }
  chooser.addEventListener("change",()=>{
    const next=chooser.value;
    try{collect();choose(next);}catch(error){chooser.value=editor.elements[0]?.dataset.entry||"";message.textContent=error.message;}
  });
  $("diningAdd").onclick=()=>{
   try{collect();const id="dining-"+crypto.randomUUID();rows.push({id,name:"مكان جديد",category:"food",keywords:"",label:"",notes:[],links:[],images:[],menu:[]});choose(id);}
   catch(error){message.textContent=error.message;}
  };
  $("diningDelete").onclick=()=>{rows=rows.filter(r=>r.id!==chooser.value);choose();};
  $("diningDraft").onclick=()=>save(false);
  $("diningPublish").onclick=()=>save(true);
 }catch(error){message.textContent=error.message;}
}));
