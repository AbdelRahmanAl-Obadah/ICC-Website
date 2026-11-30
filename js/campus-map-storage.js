import { db } from "./firebase-init.js";
import { doc, getDoc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { normalizeCampus } from "./campus-map-config.js";

function configDoc() {
  if (!db) throw new Error("Firebase is unavailable.");
  return doc(db,"siteContent","campusMap");
}
export async function loadCampusRecord() {
  const snapshot=await getDoc(configDoc());
  return snapshot.exists() ? snapshot.data() : {};
}
export async function writeCampus(raw,{publish=false,revision=0}={}) {
  const values=normalizeCampus(raw);
  const ref=configDoc();
  return runTransaction(db,async transaction=>{
    const snapshot=await transaction.get(ref);
    const current=snapshot.data()||{};
    if((current.revision||0)!==revision) throw new Error("This map changed in another session. Reload before saving.");
    const next=revision+1;
    transaction.set(ref,{
      draft:values,revision:next,updatedAt:serverTimestamp(),
      ...(publish?{published:values,publishedAt:serverTimestamp()}:{}),
    },{merge:true});
    return next;
  });
}
