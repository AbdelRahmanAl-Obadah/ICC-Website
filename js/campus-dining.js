import { publicDining,diningAreas,categories,httpsUrl } from "./campus-dining-store.js";
const $=id=>document.getElementById(id);
const text={
 title:["Campus dining & facilities","مطاعم ومرافق الجامعة"],intro:["Find menus, opening details and locations around campus.","دور على مطعم أو كافتيريا أو متجر، وشوف المنيو والموقع."],
 search:["Search places or menu items","ابحث عن مكان أو صنف في المنيو"],all:["All categories","كل الفئات"],food:["Food","الطعام"],drinks:["Drinks","المشروبات"],
 sweets:["Sweets","الحلويات"],market:["Markets","السوبرماركت"],cafeteria:["Cafeterias","الكافتيريات"],delivery:["Other vendors","أماكن أخرى"],facility:["Campus facilities","مرافق الحرم"],
 maps:["Google Maps","خرائط Google"],map:["Campus map","خريطة الحرم"],menu:["View menu","عرض المنيو"],close:["Close","إغلاق"],
 empty:["No matching places.","ما في أماكن مطابقة."],count:["places","مكان"],source:["Source: A3enk","المصدر: عينك"],
 notice:["Some outlets may close on Saturday exam days. Check opening hours before visiting.","بعض الأماكن بتسكر أيام امتحانات السبت. تأكّد من الدوام قبل ما تروح."]
};
const t=key=>text[key][document.documentElement.lang==="ar"?1:0];
const rows=await publicDining();
const search=$("diningSearch"),filter=$("diningFilter"),dialog=$("diningMenu");
const area=new URLSearchParams(location.search).get("area");
const normalize=value=>value.toLowerCase().normalize("NFKD").replace(/[\p{M}ـ]/gu,"").replace(/[أإآ]/g,"ا").trim();
function el(tag,value,cls){
 const node=document.createElement(tag);
 if(value)node.textContent=value;
 if(cls)node.className=cls;
 return node;
}
function external(url,label){
 const link=el("a",label,"btn btn--outline");
 link.href=httpsUrl(url);link.target="_blank";link.rel="noopener noreferrer";
 return link;
}
function contactLinks(links){
 const group=el("div",null,"dining-contacts");
 const seen=new Set();
 for(const {url} of links){
  const {hostname,pathname}=new URL(url);
  const number=hostname==="wa.me" ? pathname.match(/^\/(\d{7,15})\/?$/)?.[1] : null;
  const instagram=hostname==="instagram.com" || hostname==="www.instagram.com";
  if((!number&&!instagram)||seen.has(url))continue;
  seen.add(url);
  const link=external(url,number?"WhatsApp":"Instagram");
  link.className="dining-contact";
  if(number){
   const digits=el("bdi","+"+number);
   digits.dir="ltr";
   link.append(digits);
  }
  group.append(link);
 }
 return group;
}
function menu(row){
 $("diningMenuTitle").textContent=row.name;
 const content=$("diningMenuBody");
 content.replaceChildren();
 for(const section of row.menu){
  const group=el("section",null,"menu-group");
  group.append(el("h3",section.title));
  const list=el("ul",null,"menu-items");
  for(const item of section.items){
   const li=el("li");
   const [label,price]=item.split(" | ");
   li.append(el("span",label));
   if(price) li.append(el("strong",price,"menu-price"));
   li.dir="auto";
   list.append(li);
  }
  group.append(list);content.append(group);
 }
 dialog.showModal();
}
function render(){
 const query=normalize(search.value);
 const visible=rows.filter(row=>(!filter.value||row.category===filter.value)&&
   (!area||!Object.hasOwn(diningAreas,area)||row.links.some(l=>l.area===area))&&
   normalize([row.name,row.keywords,row.label,...row.notes,...row.menu.flatMap(m=>m.items)].join(" ")).includes(query));
 $("diningCount").textContent=visible.length?visible.length+" "+t("count"):t("empty");
 $("diningCards").replaceChildren(...visible.map(row=>{
  const card=el("article",null,"dining-card");
  card.append(el("small",t(row.category)),el("h2",row.name));
  const locations=el("div",null,"dining-locations");
  const places=row.links.filter(link=>link.area || new URL(link.url).pathname.endsWith("/campus-map.html"));
  const locationTitle=el("strong","Location","dining-location-label");
  locations.append(locationTitle);
  const list=el("div",null,"dining-location-list");
  const arabic=document.documentElement.lang==="ar";
  for(const link of places){
   const label=link.area?diningAreas[link.area][arabic?"ar":"en"]:t("map");
   const destination=external(link.url,label);
   destination.className="dining-location-link";
   list.append(destination);
  }
  if(!places.length)list.append(el("span",arabic?"غير محدد":"Unlisted"));
  locations.append(list);
  card.append(locations);
  const contacts=contactLinks(row.links);
  if(contacts.childElementCount)card.append(contacts);
  if(row.menu.length){
   const actions=el("div",null,"dining-actions");
   const button=el("button",t("menu"),"btn btn--primary");button.type="button";
   button.addEventListener("click",()=>menu(row));actions.append(button);
   card.append(actions);
  }
  return card;
 }));
}
function translate(){
 for(const e of document.querySelectorAll("[data-dining-text]"))e.textContent=t(e.dataset.diningText);
 const previous=filter.value;
 filter.replaceChildren(new Option(t("all"),""),...categories.map(c=>new Option(t(c),c)));
 filter.value=previous;
 render();
}
search.addEventListener("input",render);filter.addEventListener("change",render);
dialog.addEventListener("close",()=>$("diningMenuBody").replaceChildren());
document.addEventListener("icc:languagechange",translate);
translate();
