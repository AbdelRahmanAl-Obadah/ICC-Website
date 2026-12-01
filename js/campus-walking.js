// Campus schematic coordinates. The paths model the roads and access spurs
// visible in the aerial reference, not an indoor or accessibility survey.
const southY = 583;
const network = {
  farw:[114,southY],medWest:[165,southY],medEast:[350,southY],w:[458,southY],
  sw:[620,southY],gateTurn:[714,southY],g:[767,southY],se:[912,southY],
  engWest:[1100,southY],e:[1218,southY],engMid:[1298,southY],engEast:[1405,southY],fare:[1470,southY],
  nw:[620,187],n:[753,187],ne:[912,187],stadium:[1328,187],top:[1377,187],
  cw:[620,393],ce:[912,395],westRoad:[620,296],eastRoad:[912,300],
  wp:[114,520],ep:[1045,422],gateApproach:[714,704],
  medNorthWest:[128,296],medNorthMid:[230,296],medNorthEast:[338,296],mallNorth:[505,296],
  medSouthWest:[165,520],medSouthEast:[350,521],mallSouth:[458,540],
  engNorthWest:[1080,300],engNorthMid:[1240,300],engNorthEast:[1400,300],
  engSouthWest:[1100,534],engSouthMid:[1298,534],engSouthEast:[1405,534],
};
const chains = [
  ["farw","medWest","medEast","w","sw","gateTurn","g","se","engWest","e","engMid","engEast","fare"],
  ["nw","westRoad","cw","sw"],["ne","eastRoad","ce","se"],["nw","n","ne","stadium","top"],
  ["medNorthWest","medNorthMid","medNorthEast","mallNorth","westRoad"],
  ["eastRoad","engNorthWest","engNorthMid","engNorthEast"],
  ["farw","wp","medSouthWest","medWest"],["medEast","medSouthEast"],["w","mallSouth"],
  ["engWest","engSouthWest"],["engMid","engSouthMid"],["engEast","engSouthEast"],
  ["ce","ep"],["gateTurn","gateApproach"],
];
const links = new Map(Object.keys(network).map(key=>[key,[]]));
for (const chain of chains) for (let i=1;i<chain.length;i++) {
  const a=chain[i-1],b=chain[i];
  const cost=Math.hypot(network[a][0]-network[b][0],network[a][1]-network[b][1]);
  links.get(a).push([b,cost]);
  links.get(b).push([a,cost]);
}

const approachNames = {
  gateApproach:["Main gate approach","مدخل البوابة الرئيسية"],
  medNorth:["Upper approach to the medical faculties","المدخل العلوي للكليات الطبية"],
  medSouth:["Lower approach to the medical faculties","المدخل السفلي للكليات الطبية"],
  engNorth:["Upper approach to the engineering faculties","المدخل العلوي للكليات الهندسية"],
  engSouth:["Lower approach to the engineering faculties","المدخل السفلي للكليات الهندسية"],
  mallNorth:["Upper approach to the teaching halls","المدخل العلوي لمجمّع القاعات"],
  mallSouth:["Lower approach to the teaching halls","المدخل السفلي لمجمّع القاعات"],
  campus:["Campus road near the destination","طريق الحرم القريب من الوجهة"],
};

function access(place) {
  if (place.id==="place-1" || place.id==="place-44") return ["gateApproach","gateApproach"];
  if (place.node==="cw" && place.x<600) {
    const end=place.y<420?"mallNorth":"mallSouth";
    return [end,end];
  }
  let options, family;
  if(place.cat==="medical"&&place.node!=="nw"){
    const north=place.y<405;
    options=north?["medNorthWest","medNorthMid","medNorthEast"]:["medSouthWest","medSouthEast"];
    family=north?"medNorth":"medSouth";
  } else if (place.cat==="engineering"&&place.x>1045&&place.x<1465){
    const north=place.y<425;
    options=north?["engNorthWest","engNorthMid","engNorthEast"]:["engSouthWest","engSouthMid","engSouthEast"];
    family=north?"engNorth":"engSouth";
  }
  if(options) return [options.reduce((a,b)=>Math.abs(network[a][0]-place.x)<=Math.abs(network[b][0]-place.x)?a:b),family];
  return [place.node,"campus"];
}

export function walkingRoute(from,to,language) {
  const [origin,originFamily]=access(from);
  const [destination,destinationFamily]=access(to);
  if(!links.has(origin)||!links.has(destination)) return null;
  const pending=new Set(links.keys());
  const scores=new Map([[origin,0]]);
  const previous=new Map();
  const dist=key=>scores.get(key)??Infinity;
  while(pending.size){
    const current=[...pending].reduce((a,b)=>dist(a)<=dist(b)?a:b);
    pending.delete(current);
    if(current===destination) break;
    for(const [next,cost] of links.get(current)){
      if(!pending.has(next)||dist(current)+cost>=dist(next)) continue;
      scores.set(next,dist(current)+cost);
      previous.set(next,current);
    }
  }
  if(!scores.has(destination)) return null;
  const route=[destination];
  while(previous.has(route[0])) route.unshift(previous.get(route[0]));
  const lang=language==="ar"?1:0;
  return {points:route.map(key=>network[key]), origin:approachNames[originFamily][lang],
    destination:approachNames[destinationFamily][lang]};
}
