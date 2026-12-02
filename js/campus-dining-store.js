import { diningDefaults } from "./campus-dining-data.js";
export const diningAreas={
 bus:{en:"Bus terminal",ar:"مجمع الباصات",x:1360,y:638},
 nursing:{en:"Nursing square",ar:"سكوير التمريض",x:180,y:370},
 medical:{en:"Medical cafeteria",ar:"كافيتيريا الطبية",x:220,y:520},
 engineering:{en:"Engineering shops",ar:"محلات الهندسية",x:1225,y:348},
 "engineering-cafe":{en:"Engineering cafeteria",ar:"كافيتيريا الهندسية",x:1240,y:319},
 stadium:{en:"Near the stadium",ar:"بجانب الملعب",x:1280,y:304},
 mall:{en:"Teaching halls mall",ar:"مول القاعات التدريسية",x:512,y:410}
};
export const categories=["food","drinks","sweets","market","cafeteria","delivery","facility"];
export const httpsUrl=value=>{
 try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password?u.href:"";}
 catch{return "";}
};
export function validateDining(rows){
 if(!Array.isArray(rows)||rows.length>150) throw Error("Use a list of at most 150 entries.");
 const ids=new Set();
 for(const row of rows){
   if(!row||typeof row.id!=="string"||!/^[a-z0-9-]{1,64}$/.test(row.id)||ids.has(row.id)||
      typeof row.name!=="string"||!row.name.trim()||!categories.includes(row.category)||
      !["keywords","label"].every(k=>typeof row[k]==="string")||
      !Array.isArray(row.notes)||!row.notes.every(n=>typeof n==="string")||
      !Array.isArray(row.links)||!row.links.every(l=>l&&httpsUrl(l.url)&&typeof l.label==="string"&&(!l.area||Object.hasOwn(diningAreas,l.area)))||
      !Array.isArray(row.images)||!row.images.every(i=>i&&httpsUrl(i.url)&&typeof i.alt==="string")||
      !Array.isArray(row.menu)||!row.menu.every(m=>m&&typeof m.title==="string"&&Array.isArray(m.items)&&m.items.every(i=>typeof i==="string"))){
      throw Error("Invalid directory entry: "+(row?.name||row?.id||""));
   }
   ids.add(row.id);
 }
 if(new TextEncoder().encode(JSON.stringify(rows)).length>300000) throw Error("The directory is too large.");
 return rows;
}
async function backend(){
 const [{db},api]=await Promise.all([import("./firebase-init.js"),import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js")]);
 if(!db) throw Error("Firebase is unavailable.");
 return {db,api,ref:api.doc(db,"siteContent","campusDining")};
}
export async function loadDiningRecord(){
 const {api,ref}=await backend();
 return (await api.getDoc(ref)).data()||{};
}
export function withTextMenus(rows, version){
 if(version===1) return rows;
 const defaults=new Map(diningDefaults.map(row=>[row.id,row]));
 return rows.map(row=>{
  const baseline=defaults.get(row.id);
  return baseline && !row.menu.length && row.images.length ? {...row,menu:baseline.menu} : row;
 });
}
export async function publicDining(){
 try{
  const record=await Promise.race([loadDiningRecord(),new Promise(resolve=>setTimeout(()=>resolve({}),2200))]);
  return record.published ? withTextMenus(validateDining(record.published),record.publishedMenuVersion) : diningDefaults;
 }catch{return diningDefaults;}
}
export async function saveDining(rows,revision,publish){
 validateDining(rows);
 const {db,api,ref}=await backend();
 return api.runTransaction(db,async tx=>{
  const current=(await tx.get(ref)).data()||{};
  if((current.revision||0)!==revision) throw Error("Another editor saved changes. Reload and try again.");
  tx.set(ref,{draft:rows,draftMenuVersion:1,revision:revision+1,changedAt:api.serverTimestamp(),...(publish?{published:rows,publishedMenuVersion:1}:{})},{merge:true});
  return revision+1;
 });
}
