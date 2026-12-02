import { publicDining,diningAreas,categories,httpsUrl } from "./campus-dining-store.js";
const $=id=>document.getElementById(id);
const text={
 title:["Campus dining & facilities","مطاعم ومرافق الجامعة"],intro:["Find menus, opening details and locations around campus.","دور على مطعم أو كافتيريا أو متجر، وشوف المنيو والموقع."],
 search:["Search places or menu items","ابحث عن مكان أو صنف في المنيو"],all:["All categories","كل الفئات"],food:["Food","الطعام"],drinks:["Drinks","المشروبات"],
 sweets:["Sweets","الحلويات"],market:["Markets","السوبرماركت"],cafeteria:["Cafeterias","الكافتيريات"],delivery:["Delivery","التوصيل"],facility:["Campus facilities","مرافق الحرم"],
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
function menu(row){
 $("diningMenuTitle").textContent=row.name;
 const content=$("diningMenuBody");
 content.replaceChildren();
 for(const section of row.menu){
  const list=el("ul");
  list.append(...section.items.map(item=>el("li",item)));
  content.append(el("h3",section.title),list);
 }
 for(const picture of row.images){
  const link=external(picture.url,picture.alt||row.name);
  const img=el("img");
  img.src=httpsUrl(picture.url);img.alt=picture.alt;img.loading="lazy";
  img.addEventListener("error",()=>{link.replaceChildren(document.createTextNode(picture.alt||row.name));},{once:true});
  link.className="dining-image";link.replaceChildren(img);content.append(link);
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
  for(const note of row.notes){const p=el("p",note);p.dir="auto";card.append(p);}
  const actions=el("div",null,"dining-actions");
  if(row.images.length||row.menu.length){
   const button=el("button",t("menu"),"btn btn--primary");button.type="button";
   button.addEventListener("click",()=>menu(row));actions.append(button);
  }
  for(const link of row.links){
   actions.append(external(link.url,link.label));
   if(link.area){
    const map=el("a",t("map")+" · "+diningAreas[link.area][document.documentElement.lang==="ar"?"ar":"en"],"btn btn--outline");
    map.href="campus-map.html?dining="+encodeURIComponent(link.area);
    actions.append(map);
   }
  }
  card.append(actions);return card;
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
