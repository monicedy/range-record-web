import {STORAGE_KEY,blank,finite,dateKey,localNow,parseTimestamp,validDate,byTime,coreKey,isSample,validateBackup,summarize,odometerIntervals,chargeSummary,moneyYuan,parseKwh} from './core.mjs';
const $=id=>document.getElementById(id), $all=s=>[...document.querySelectorAll(s)];
const fmt=(n,d=1)=>finite(n)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:d,minimumFractionDigits:0}).format(n):'—';
const val=(n,unit,d=1)=>finite(n)?fmt(n,d)+unit:'—';
const unitMoney=n=>finite(n)?'¥'+n.toFixed(2):'—';
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const niceTime=s=>s.replace('T',' ');
let state=blank(),lastRaw=null,storageError=false,activeTab='range',period='record',metric='display',anchorId=null,month='',editingRecord=null,editingCharge=null,toastTimer;
function toast(message){const t=$('toast');t.textContent=message;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3400);}
function showStorageWarning(message){$('storage-warning').textContent=message;$('storage-warning').hidden=false;}
function updateStorageBadge(){const b=$('local-badge');b.replaceChildren();const dot=document.createElement('span');b.append(dot,document.createTextNode(storageError?'存储待恢复':' 本地存储'));}
function load(){
 try{lastRaw=localStorage.getItem(STORAGE_KEY);if(lastRaw!==null)state=validateBackup(JSON.parse(lastRaw));else state=blank();storageError=false;$('storage-warning').hidden=true;}
 catch(e){storageError=true;showStorageWarning('浏览器本地存储读取失败，原值未覆盖。请在「设置与备份」导出原始备份，再导入有效的 JSON 恢复。');}
 updateStorageBadge();
}
function save(next,{recovery=false}={}){
 try{
  if(storageError&&!recovery)throw Error('本地存储待恢复，请先导出备份并导入有效 JSON。');
  const current=localStorage.getItem(STORAGE_KEY);
  if(current!==lastRaw){load();render();throw Error('另一个标签页的记录已更改，已刷新，请重新操作。');}
  const encoded=JSON.stringify(next);localStorage.setItem(STORAGE_KEY,encoded);
  state=next;lastRaw=encoded;storageError=false;$('storage-warning').hidden=true;updateStorageBadge();return true;
 }catch(e){toast(e.message||'保存失败，原记录未更改');return false}
}
function setTab(tab){
 activeTab=tab;for(const name of ['range','charge','settings']){$('view-'+name).hidden=tab!==name;}
 for(const btn of $all('[data-tab]')){const active=btn.dataset.tab===tab;btn.classList.toggle('active',active);btn.setAttribute('aria-selected',String(active));}
}
function render(){
 renderRange();renderCharge();renderSettings();
}
function renderRange(){
 const records=[...state.records].sort(byTime),points=summarize(records,state.config,'record'),latest=points.at(-1),record=latest&&records.find(r=>r.id===latest.recordIds.at(-1)),lastMeasured=[...points].reverse().find(p=>p.official!=null||p.consumption!=null);
 $('latest-info').textContent=record?'最新观测 '+niceTime(record.recordedAt):'新增记录，或导入安卓 JSON 备份';
 $('latest-display').textContent=val(latest?.display?.percent,'%');
 $('latest-display-detail').textContent=latest?.display?`实际 ${fmt(latest.display.km,2)} km ÷ 表显下降 ${fmt(latest.display.drop,2)} km`:'没有有效的两次总里程与正向表显下降';
 $('latest-soc').textContent=val(record?.socPercent,'%');
 $('latest-range').textContent=val(record?.remainingRangeKm,' km');
 $('latest-official').textContent=val(lastMeasured?.official,'%');
 $('latest-consumption').textContent=val(lastMeasured?.consumption,'');
 const prior=lastMeasured&&latest&&lastMeasured.label!==latest.label;
 $('official-info').textContent=lastMeasured?(prior?'历史有效区间 '+niceTime(lastMeasured.label):'同一放电区间'):(state.config?'数据不足，至少 5 km / 3%':'请先设置车辆参数');
 $('consumption-info').textContent=lastMeasured?(prior?'历史估算 · kWh/100 km':'kWh/100 km · 估算'):(state.config?'数据不足，非实测':'请先设置电池容量');
 $('latest-odo').textContent=val(record?.odometerKm,'',2);$('latest-odo').nextElementSibling.textContent='km · 实际里程唯一来源';
 const odoByEnd=new Map(odometerIntervals(records).map(s=>[s.end.id,s]));
 const conflict=new Map();for(const r of records.filter(r=>!isSample(r))){const a=conflict.get(r.recordedAt)||new Set();a.add(coreKey(r));conflict.set(r.recordedAt,a);}
 $('record-count').textContent=String(records.length);
 $('records').innerHTML=records.length?[...records].reverse().map(r=>{
 const s=odoByEnd.get(r.id);const ratio=s?.drop!=null?s.km/s.drop*100:null;
 let tags=r.isAfterCharge?'<span class="tag">充电后</span>':'';
 if(isSample(r))tags+='<span class="tag">历史演示记录 · 不计</span>';
 if(conflict.get(r.recordedAt)?.size>1)tags+='<span class="tag">时间冲突 · 不计</span>';
 return `<div class="record"><div><div class="record-time">${safe(niceTime(r.recordedAt))}${tags}</div><div class="record-line">电量 ${fmt(r.socPercent)}% <strong>· 表显 ${fmt(r.remainingRangeKm,2)} km</strong></div><div class="record-sub">总里程 ${val(r.odometerKm,' km',2)} · 本段实际 ${val(s?.km,' km',2)} · 达成 ${val(ratio,'%')}</div></div><div class="record-actions"><button data-action="edit-record" data-id="${safe(r.id)}">编辑</button><button data-action="delete-record" data-id="${safe(r.id)}" class="delete">删除</button></div></div>`;
 }).join(''):'<div class="empty"><b>还没有续航记录</b>点击新增记录，或导入 Android 版导出的 JSON 数据。<br>不预置任何个人数据。</div>';
 renderChart();
}
const metricInfo={display:{label:'表显达成率',unit:'%',get:p=>p.display?.percent??null},official:{label:'官标达成率',unit:'%',get:p=>p.official},soc:{label:'剩余电量',unit:'%',get:p=>p.soc},consumption:{label:'估算电耗',unit:' kWh/100 km',get:p=>p.consumption},mileage:{label:'实际里程',unit:' km',get:p=>p.mileage}};
function points(){return summarize(state.records,state.config,period);}
function renderChart(){
 const p=points(),m=metricInfo[metric],index=anchorId?p.findIndex(b=>b.recordIds.includes(anchorId)):-1,i=index>=0?index:p.length-1,b=p[i];
 for(const el of $all('[data-period]')){const active=period===el.dataset.period;el.classList.toggle('active',active);el.setAttribute('aria-pressed',String(active));}
 for(const el of $all('[data-metric]')){const active=metric===el.dataset.metric;el.classList.toggle('active',active);el.setAttribute('aria-pressed',String(active));}
 $('chart-prev').disabled=i<=0;$('chart-next').disabled=i<0||i>=p.length-1;
 $('selected-date').textContent=b?niceTime(b.label)+' · '+m.label:'暂无数据';
 $('selected-value').textContent=b?val(m.get(b),m.unit,metric==='mileage'?2:1):'—';
 $('selected-mileage').textContent=b?(period==='day'?(b.complete?'全天实际里程':'当日已确认里程（未覆盖全天）'):'本段实际里程')+': '+val(b.mileage,' km',2):'';
 $('selected-formula').textContent=b&&metric==='display'&&b.display?`有效实际 ${fmt(b.display.km,2)} km ÷ 表显下降 ${fmt(b.display.drop,2)} km（${b.display.count} 段）`:b&&metric==='consumption'&&finite(b.measuredKm)?`有效里程 ${fmt(b.measuredKm,2)} km · 估算用电 ${fmt(b.energy,2)} kWh`:'';
 // Limit the visual window but preserve the whole data set and selected record.
 const maxPoints=35,start=Math.max(0,Math.min(i-Math.floor(maxPoints/2),p.length-maxPoints));const visible=p.slice(start,start+maxPoints),v=visible.map(m.get);
 if(!v.some(finite)){$('chart').innerHTML='<div class="empty"><b>暂无可绘制的有效数据</b>录入两条以上有效记录后查看趋势。</div>';return}
 const W=640,H=190,L=43,R=18,T=15,B=30,plotW=W-L-R,plotH=H-T-B;
 const reference=metric==='display'||metric==='official'?100:0,max=metric==='soc'?100:Math.max(1,reference,...v.filter(finite))*1.12;
 const x=j=>visible.length===1?L+plotW/2:L+j*plotW/(visible.length-1),y=n=>T+plotH*(1-Math.max(0,n)/max);
 let svg=`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
 for(let k=0;k<=4;k++){const n=max*k/4,Y=y(n);svg+=`<line x1="${L}" y1="${Y}" x2="${W-R}" y2="${Y}" class="gridline"/><text x="${L-6}" y="${Y+3}" text-anchor="end" class="axis-label">${safe(fmt(n,0))}</text>`;}
 if(reference)svg+=`<line x1="${L}" y1="${y(reference)}" x2="${W-R}" y2="${y(reference)}" class="reference"/>`;
 let path='',started=false;for(let j=0;j<v.length;j++){if(!finite(v[j])){started=false;continue}path+=(started?' L':' M')+x(j).toFixed(2)+' '+y(v[j]).toFixed(2);started=true;}
 svg+=`<path d="${path}" class="line"/>`;
 for(let j=0;j<v.length;j++){const point=visible[j];if(finite(v[j]))svg+=`<circle class="dot ${start+j===i?'active':''}" data-index="${start+j}" cx="${x(j)}" cy="${y(v[j])}" r="${start+j===i?5:3.5}"><title>${safe(niceTime(point.label)+' '+fmt(v[j],1)+m.unit)}</title></circle>`;
 if(j===0||j===v.length-1||v.length>3&&j===Math.floor(v.length/2)){const text=point.label.includes('T')?point.label.slice(5,10)+' '+point.label.slice(11,16):point.label.slice(5);svg+=`<text x="${x(j)}" y="${H-7}" text-anchor="${j===0?'start':j===v.length-1?'end':'middle'}" class="axis-label">${safe(text)}</text>`;}}
 svg+='</svg>';$('chart').innerHTML=svg;$('chart').setAttribute('aria-label',m.label+'趋势，共 '+visible.length+' 个观测点');
}
function selectPoint(index){const b=points()[index];if(b){anchorId=b.recordIds.at(-1);renderChart();}}
function renderCharge(){
 const days=[...state.chargeDays].sort((a,b)=>b.date.localeCompare(a.date));const months=[...new Set(days.map(d=>d.date.slice(0,7)))];if(month&&!months.includes(month))month='';
 $('month-filter').innerHTML='<option value="">全部记录</option>'+months.map(m=>`<option value="${safe(m)}">${safe(m)}</option>`).join('');$('month-filter').value=month;
 const listed=month?days.filter(d=>d.date.startsWith(month)):days,summary=chargeSummary(listed,state.records);
 $('grid-total').textContent=listed.length?val(summary.gridWh/1000,' kWh',3):'—';
 $('cost-total').textContent=listed.length?unitMoney(summary.cost):'—';
 $('battery-total').textContent=summary.matchedGridWh>0?val(summary.batteryWh/1000,' kWh',3):'—';
 $('loss-total').textContent=summary.lossPercent!=null?val(summary.lossPercent,'%'):'—';
 $('loss-info').textContent=summary.lossPercent!=null?`损耗 ${fmt(summary.lossWh/1000,3)} kWh${summary.estimatedDays?' · 含估算':''}`:'缺有效电表/电池配对';
 $('cost-km').textContent=finite(summary.costPerKm)?'¥'+summary.costPerKm.toFixed(3):'—';
 $('ledger-info').textContent=`已记录 ${listed.length} 天${summary.invalidDays?' · '+summary.invalidDays+' 天充入量高于电表，已排除损耗统计':''}`;
 $('charges').innerHTML=listed.length?listed.map(d=>{
 const loss=d.batteryWh!=null&&d.gridWh>0&&d.batteryWh<=d.gridWh?d.gridWh-d.batteryWh:null;
 return `<div class="record"><div><div class="record-time">${safe(d.date)} ${d.batteryEstimated?'<span class="tag">含估算充入</span>':''}</div><div class="record-line">电表 ${fmt(d.gridWh/1000,3)} kWh <strong>· ${unitMoney(moneyYuan(d.gridWh))}</strong></div><div class="record-sub">电池充入 ${val(d.batteryWh==null?null:d.batteryWh/1000,' kWh',3)} · 损耗 ${val(loss==null?null:loss/1000,' kWh',3)}${d.batteryWh!=null&&d.batteryWh>d.gridWh?' · 待核对':''}</div></div><div class="record-actions"><button data-action="edit-charge" data-id="${safe(d.date)}">编辑</button><button data-action="delete-charge" data-id="${safe(d.date)}" class="delete">删除</button></div></div>`;
 }).join(''):'<div class="empty"><b>还没有充电记录</b>添加电表每日用电量，或导入安卓备份。</div>';
}
function renderSettings(){$('capacity').value=state.config?.batteryCapacityKwh??'';$('rated').value=state.config?.ratedRangeKm??'';$('storage-info').textContent=`续航 ${state.records.length} 条 · 充电 ${state.chargeDays.length} 天 · 数据仅在当前浏览器保存`;}
function id(){return crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16)).join('-');}
function openRecord(r=null){editingRecord=r;$('record-title').textContent=r?'编辑续航记录':'新增续航记录';$('record-time').value=r?.recordedAt??localNow();$('record-soc').value=r?.socPercent??'';$('record-range').value=r?.remainingRangeKm??'';$('record-odo').value=r?.odometerKm??'';$('record-charge').checked=!!r?.isAfterCharge;$('record-dialog').showModal();}
function openCharge(d=null){editingCharge=d;$('charge-title').textContent=d?'编辑充电账本':'新增充电账本';$('charge-date').value=d?.date??dateKey();$('charge-grid').value=d?String(d.gridWh/1000):'';$('charge-battery').value=d?.batteryWh!=null?String(d.batteryWh/1000):'';$('charge-estimated').checked=!!d?.batteryEstimated;$('charge-dialog').showModal();}
$('add-record').onclick=()=>openRecord();$('add-charge').onclick=()=>openCharge();
$all('[data-tab]').forEach(b=>b.onclick=()=>{setTab(b.dataset.tab);render();});
$all('[data-period]').forEach(b=>b.onclick=()=>{period=b.dataset.period;renderChart();});$all('[data-metric]').forEach(b=>b.onclick=()=>{metric=b.dataset.metric;renderChart();});
$('chart-prev').onclick=()=>{const p=points();let i=p.findIndex(b=>b.recordIds.includes(anchorId));if(i<0)i=p.length-1;selectPoint(i-1);};
$('chart-next').onclick=()=>{const p=points();let i=p.findIndex(b=>b.recordIds.includes(anchorId));if(i<0)i=p.length-1;selectPoint(i+1);};
$('chart').onclick=e=>{const dot=e.target.closest('[data-index]');if(dot)selectPoint(Number(dot.dataset.index));};
$('month-filter').onchange=e=>{month=e.target.value;renderCharge();};
$all('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
$('record-form').onsubmit=e=>{
 e.preventDefault();const time=parseTimestamp($('record-time').value);if(!time){toast('请填写有效时间');return}
 const rec={id:editingRecord&&!isSample(editingRecord)?editingRecord.id:id(),recordedAt:time.iso,socPercent:Number($('record-soc').value),remainingRangeKm:Number($('record-range').value),odometerKm:$('record-odo').value===''?null:Number($('record-odo').value),dailyDistanceKm:editingRecord?.dailyDistanceKm??null,isAfterCharge:$('record-charge').checked};
 const other=state.records.filter(r=>r.id!==editingRecord?.id);
 if(other.some(r=>coreKey(r)===coreKey(rec))){toast('同一时间的相同核心记录已存在，不重复保存');return;}
 if(other.some(r=>r.recordedAt===rec.recordedAt)&&!confirm('同一时刻存在不同读数。这些冲突记录不会参与里程区间计算。仍要保存？'))return;
 try{const next=validateBackup({...state,records:[...other,rec]});if(save(next)){anchorId=rec.id;$('record-dialog').close();render();toast('已保存到浏览器');}}catch(err){toast(err.message);}
};
$('charge-form').onsubmit=e=>{
 e.preventDefault();const date=$('charge-date').value,grid=parseKwh($('charge-grid').value),battery=$('charge-battery').value===''?null:parseKwh($('charge-battery').value);
 if(!validDate(date)||grid==null||($('charge-battery').value!==''&&battery==null)){toast('日期或电量无效，电量支持最多 3 位小数');return}
 if($('charge-estimated').checked&&battery==null){toast('请输入估算充入量');return}
 const occupied=state.chargeDays.find(d=>d.date===date);
 if(occupied&&occupied.date!==editingCharge?.date&&!confirm('这一天已有电表合计。确定替换旧值？不会累加。'))return;
 if(battery!=null&&battery>grid&&!confirm('电池充入高于电表取电，此条不会用于损耗统计。保存待核对？'))return;
 const day={date,gridWh:grid,batteryWh:battery,distanceKm:editingCharge?.distanceKm??occupied?.distanceKm??null,batteryEstimated:$('charge-estimated').checked};
 try{const next=validateBackup({...state,chargeDays:[...state.chargeDays.filter(d=>d.date!==date&&d.date!==editingCharge?.date),day]});if(save(next)){$('charge-dialog').close();month=date.slice(0,7);render();toast('充电账本已保存');}}catch(err){toast(err.message);}
};
$('records').onclick=e=>{const b=e.target.closest('[data-action]');if(!b)return;const r=state.records.find(r=>r.id===b.dataset.id);if(!r)return;if(b.dataset.action==='edit-record')openRecord(r);else if(confirm('确定删除这一条记录？建议先导出备份。')&&save({...state,records:state.records.filter(x=>x.id!==r.id)})){anchorId=null;render();toast('记录已删除');}};
$('charges').onclick=e=>{const b=e.target.closest('[data-action]');if(!b)return;const d=state.chargeDays.find(d=>d.date===b.dataset.id);if(!d)return;if(b.dataset.action==='edit-charge')openCharge(d);else if(confirm('确定删除这一天的充电账本？')&&save({...state,chargeDays:state.chargeDays.filter(x=>x.date!==d.date)})){render();toast('账本已删除');}};
$('config-form').onsubmit=e=>{e.preventDefault();const c=$('capacity').value,r=$('rated').value;if(!c||!r||!finite(Number(c))||!finite(Number(r))||Number(c)<=0||Number(r)<=0){toast('请填写有效的电池容量和标称续航');return;}if(save({...state,config:{batteryCapacityKwh:Number(c),ratedRangeKm:Number(r)}})){render();toast('车辆参数已保存');}};
function exportFile(){const backup=storageError&&lastRaw!=null?lastRaw:JSON.stringify(state,null,2),blob=new Blob([backup],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='range-record-'+dateKey()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('JSON 备份已生成');}
$('export-json').onclick=exportFile;$('import-json').onclick=$('import-from-range').onclick=()=>$('backup-file').click();
$('backup-file').onchange=async e=>{
 const f=e.target.files?.[0];e.target.value='';if(!f)return;
 try{if(f.size>5e6)throw Error('备份文件过大，最大 5 MB');const data=JSON.parse(await f.text()),next=validateBackup(data,state);
 const note=data.chargeDays==null?'该备份没有账本字段，保留当前账本。':'同时替换充电账本。';
 if(!confirm(`导入将替换续航记录（${next.records.length} 条）并恢复车辆参数；${note} 建议先导出当前备份。确定导入？`))return;
 if(save(next,{recovery:true})){anchorId=null;month='';render();toast('备份已在浏览器内恢复');}
 }catch(err){toast('导入失败：'+(err.message||'无效 JSON')+'，原数据未更改');}
};
$('clear-data').onclick=()=>{if(confirm('确定清空这个浏览器里的续航记录、车辆设置与充电账本？此操作不可撤销，请先导出备份。')&&save(blank(),{recovery:true})){anchorId=null;month='';render();toast('本地数据已清空');}};
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){load();render();toast('已同步当前浏览器其他标签页的变化');}});
load();render();setTab(activeTab);
