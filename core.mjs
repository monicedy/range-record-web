// Browser-only range calculations. Raw daily mileage is never a distance input.
export const STORAGE_KEY = 'range-record-web:v1';
export const blank = () => ({schemaVersion:1,config:null,records:[],chargeDays:[]});
export const finite = x => typeof x === 'number' && Number.isFinite(x);
const nonnegative = x => finite(x) && x >= 0;
const positive = x => finite(x) && x > 0;
const pad = n => String(n).padStart(2,'0');
export const dateKey = (d=new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const localNow = (d=new Date()) => `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
export function parseTimestamp(value) {
 if(typeof value !== 'string') return null;
 const m=value.trim().replace(' ','T').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/);
 if(!m) return null;
 const [y,mo,d,h,mi,s]=m.slice(1,7).map(x=>Number(x??0));
 if(y<1900||y>2200||mo<1||mo>12||d<1||d>31||h>23||mi>59||s>59)return null;
 const frac=(m[7]||'').replace(/0+$/,'');
 const base=Date.UTC(y,mo-1,d,h,mi,s);const utc=new Date(base);
 if(utc.getUTCFullYear()!==y||utc.getUTCMonth()!==mo-1||utc.getUTCDate()!==d)return null;
 return {iso:`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${pad(s)}${frac?'.'+frac:''}`,ms:base,ns:Number(frac.padEnd(9,'0'))};
}
export function validDate(date) {return typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number(date.slice(0,4))>=2000 && Number(date.slice(0,4))<=2100 && !!parseTimestamp(date+'T00:00:00');}
export function nextDay(date){ const t=parseTimestamp(date+'T00:00:00');return new Date(t.ms+86400000).toISOString().slice(0,10);}
export function timeDiff(a,b){const x=parseTimestamp(a),y=parseTimestamp(b);return (y.ms-x.ms)/1000+(y.ns-x.ns)/1e9;}
export function byTime(a,b){return (a.recordedAt<b.recordedAt?-1:a.recordedAt>b.recordedAt?1:0)||a.id.localeCompare(b.id);}
export const coreKey = r=>JSON.stringify([r.recordedAt,r.socPercent,r.remainingRangeKm,r.odometerKm??null,!!r.isAfterCharge]);
export const isSample=r=>r.id.startsWith('init-');
const uniqueSamples=records=>{const seen=new Set();return [...records].sort(byTime).filter(r=>{const k=coreKey(r);if(seen.has(k))return false;seen.add(k);return true;});};
function record(r){
 if(!r||typeof r.id!=='string'||!r.id.trim()||r.id.length>256||!parseTimestamp(r.recordedAt)||!Number.isInteger(r.socPercent)||r.socPercent<0||r.socPercent>100||!nonnegative(r.remainingRangeKm)||!(r.odometerKm==null||nonnegative(r.odometerKm))||!(r.dailyDistanceKm==null||nonnegative(r.dailyDistanceKm))||!(r.isAfterCharge==null||typeof r.isAfterCharge==='boolean'))throw Error('续航记录含无效时间、数值或 ID。');
 return {id:r.id,recordedAt:parseTimestamp(r.recordedAt).iso,socPercent:r.socPercent,remainingRangeKm:r.remainingRangeKm,odometerKm:r.odometerKm??null,dailyDistanceKm:r.dailyDistanceKm??null,isAfterCharge:!!r.isAfterCharge};
}
function charge(day){
 if(!day||!validDate(day.date)||!Number.isSafeInteger(day.gridWh)||day.gridWh<0||day.gridWh>1e6||!(day.batteryWh==null||Number.isSafeInteger(day.batteryWh)&&day.batteryWh>=0&&day.batteryWh<=1e6)||!(day.distanceKm==null||nonnegative(day.distanceKm)&&day.distanceKm<=3000)||!(day.batteryEstimated==null||typeof day.batteryEstimated==='boolean')||(day.batteryEstimated&&day.batteryWh==null))throw Error('充电账本包含不合规的日期、用电或充入量。');
 return {date:day.date,gridWh:day.gridWh,batteryWh:day.batteryWh??null,distanceKm:day.distanceKm??null,batteryEstimated:!!day.batteryEstimated};
}
export function validateBackup(data,previous=blank()){
 if(!data||typeof data!=='object'||!Array.isArray(data.records)||data.records.length>10000)throw Error('无效备份，需包含 records 数组（最多 10000 条）。');
 const records=data.records.map(record).sort(byTime);if(new Set(records.map(r=>r.id)).size!==records.length)throw Error('备份包含重复记录 ID。');
 let config=previous.config??null;
 if(data.config!=null){if(!positive(data.config.batteryCapacityKwh)||!positive(data.config.ratedRangeKm))throw Error('车辆设置无效。');config={batteryCapacityKwh:data.config.batteryCapacityKwh,ratedRangeKm:data.config.ratedRangeKm};}
 let chargeDays=previous.chargeDays??[];
 if(data.chargeDays!=null){if(!Array.isArray(data.chargeDays)||data.chargeDays.length>10000)throw Error('充电账本格式无效。');chargeDays=data.chargeDays.map(charge).sort((a,b)=>a.date.localeCompare(b.date));if(new Set(chargeDays.map(x=>x.date)).size!==chargeDays.length)throw Error('备份包含重复充电日期。');}
 return {schemaVersion:1,config,records,chargeDays};
}
export function slots(records){
 const groups=new Map();
 for(const r of [...records].filter(r=>!isSample(r)).sort(byTime)){const g=groups.get(r.recordedAt)||[];g.push(r);groups.set(r.recordedAt,g);}
 return [...groups.values()].map(g=>new Set(g.map(coreKey)).size===1?g[0]:null);
}
export function distance(a,b){
 if(!nonnegative(a.odometerKm)||!nonnegative(b.odometerKm))return null;
 const elapsed=timeDiff(a.recordedAt,b.recordedAt);
 const delta=b.odometerKm-a.odometerKm;const km=Math.round(delta*1e9)/1e9;
 return elapsed>0&&nonnegative(km)&&km<=250*elapsed/3600+1+1e-9?km:null;
}
export function odometerIntervals(records){
 const out=[];let anchor=null,prev=null,charged=false;
 for(const r of slots(records)){
  if(!r){anchor=null;prev=null;charged=false;continue;}
  if(r.isAfterCharge||prev&&r.socPercent>prev.socPercent+2)charged=true;
  prev=r;if(r.odometerKm==null)continue;
  if(anchor){const km=distance(anchor,r);if(km!=null){const drop=Math.round((anchor.remainingRangeKm-r.remainingRangeKm)*1e9)/1e9;out.push({start:anchor,end:r,km,chargeBetween:charged,drop:!charged&&km>0&&drop>0&&finite(drop)?drop:null});}}
  anchor=r;charged=false;
 }
 return out;
}
export function completeDistance(spans,start,end){
 if(start>=end)return null;
 let cursor=start,km=0;
 for(const s of spans){
  if(s.end.recordedAt<=start||s.start.recordedAt>=end)continue;
  const left=s.start.recordedAt>start?s.start.recordedAt:start,right=s.end.recordedAt<end?s.end.recordedAt:end;
  if(left!==cursor)return null;
  if((left!==s.start.recordedAt||right!==s.end.recordedAt)&&s.km!==0)return null;
  km+=s.km;if(!finite(km))return null;
  cursor=right;if(cursor===end)return km;
 }
 return null;
}
const within=(s,day)=>s.start.recordedAt>=day+'T00:00:00'&&s.end.recordedAt<=nextDay(day)+'T00:00:00';
export function dailyMileage(spans,day){
 const local=spans.filter(s=>within(s,day)),full=completeDistance(spans,day+'T00:00:00',nextDay(day)+'T00:00:00');
 return {km:full??(local.length?local.reduce((a,s)=>a+s.km,0):null),complete:full!=null};
}
export function dischargeSegments(records){
 let groups=[],group=[],prev=null;
 for(const r of slots(records)){
  if(!r){if(group.length)groups.push(group);group=[];prev=null;continue;}
  if(prev&&(r.isAfterCharge||r.socPercent>prev.socPercent+2)){if(group.length)groups.push(group);group=[];}
  group.push(r);prev=r;
 }
 if(group.length)groups.push(group);
 const out=[];
 for(const g of groups){
  const list=g.filter(r=>r.odometerKm!=null);
  if(list.length<2)continue;
  let anchor=list[0],prev=anchor;
  for(const r of list.slice(1)){
   if(distance(prev,r)==null){anchor=r;prev=r;continue;}
   prev=r;const km=distance(anchor,r),soc=anchor.socPercent-r.socPercent;
   if(km!=null&&km>=5&&soc>=3){out.push({start:anchor,end:r,km,soc});anchor=r;}
  }
 }
 return out;
}
export function displayRatio(spans){
 const valid=spans.filter(s=>positive(s.drop)&&positive(s.km)),km=valid.reduce((a,x)=>a+x.km,0),drop=valid.reduce((a,x)=>a+x.drop,0);
 return positive(drop)&&positive(km)&&finite(km/drop*100)?{percent:km/drop*100,km,drop,count:valid.length}:null;
}
export function measuredSummary(segs,config){
 if(!segs.length||!config)return {official:null,consumption:null,measuredKm:null,energy:null};
 const km=segs.reduce((a,x)=>a+x.km,0),soc=segs.reduce((a,x)=>a+x.soc,0)/100,energy=config.batteryCapacityKwh*soc,expected=config.ratedRangeKm*soc;
 return {official:positive(expected)&&finite(km/expected*100)?km/expected*100:null,consumption:positive(km)&&finite(energy/km*100)?energy/km*100:null,measuredKm:km,energy};
}
export function summarize(records,config,period='record'){
 const samples=uniqueSamples(records).filter(r=>!isSample(r)),spans=odometerIntervals(records),segs=dischargeSegments(records);
 const bucket=(label,group,ints,meas,mileage)=>({label,recordIds:group.map(r=>r.id),soc:group.at(-1).socPercent,mileage:mileage.km,complete:mileage.complete,display:displayRatio(ints),...measuredSummary(meas,config)});
 if(period==='day'){
  const groups=new Map();for(const r of samples){const day=r.recordedAt.slice(0,10);const g=groups.get(day)||[];g.push(r);groups.set(day,g);}
  return [...groups.entries()].map(([day,g])=>bucket(day,g,spans.filter(s=>within(s,day)),segs.filter(s=>within(s,day)),dailyMileage(spans,day)));
 }
 const byEnd=new Map(spans.map(s=>[s.end.id,s])),measByEnd=new Map(segs.map(s=>[s.end.id,s]));
 return samples.map(r=>{const s=byEnd.get(r.id),m=measByEnd.get(r.id);return bucket(r.recordedAt,[r],s?[s]:[],m?[m]:[],{km:s?.km??null,complete:false});});
}
export function moneyYuan(wh){return Math.floor((wh*50+500)/1000)/100;}
export function chargeSummary(days,records){
 const ordered=[...days].sort((a,b)=>a.date.localeCompare(b.date)),matched=ordered.filter(d=>d.gridWh>0&&d.batteryWh!=null&&d.batteryWh<=d.gridWh);
 const sum=(a,k)=>a.reduce((n,x)=>n+(x[k]??0),0);
 const gridWh=sum(ordered,'gridWh'),matchedGridWh=sum(matched,'gridWh'),batteryWh=sum(matched,'batteryWh'),lossWh=matchedGridWh-batteryWh;
 const continuous=ordered.length>0&&ordered.every((d,i)=>i===0||nextDay(ordered[i-1].date)===d.date);
 const km=continuous?completeDistance(odometerIntervals(records),ordered[0].date+'T00:00:00',nextDay(ordered.at(-1).date)+'T00:00:00'):null;
 return {gridWh,matchedGridWh,batteryWh,lossWh,lossPercent:matchedGridWh>0?lossWh/matchedGridWh*100:null,cost:moneyYuan(gridWh),km,costPerKm:positive(km)?gridWh*0.0005/km:null,invalidDays:ordered.filter(x=>x.batteryWh!=null&&x.batteryWh>x.gridWh).length,estimatedDays:matched.filter(d=>d.batteryEstimated).length};
}
export function parseKwh(input){const s=String(input).trim();if(!/^\d{1,4}(\.\d{1,3})?$/.test(s))return null;const [w,f='']=s.split('.');const v=Number(w)*1000+Number(f.padEnd(3,'0'));return v<=1e6?v:null;}
