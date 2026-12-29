'use strict';
const $=id=>document.getElementById(id);
const enc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localDate=(delta=0)=>{const d=new Date(Date.now()+delta*86400000);return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)};
const TODAY=localDate(),TOMORROW=localDate(1),storeKey='market-order-book-v1';
const fresh=()=>({orders:[],prices:[]});
let state,isNew=false;try{const saved=localStorage.getItem(storeKey);isNew=!saved;state=JSON.parse(saved)||fresh()}catch{state=fresh()}
if(!Array.isArray(state.orders)||!Array.isArray(state.prices))state=fresh();
let draft=[],editId=null;
const catalog=[...new Map((window.CATALOG||[]).map(x=>[x.name,x])).values()];
const format=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
const key=(name,unit)=>JSON.stringify([name.trim(),unit.trim()]);
const persist=()=>{try{localStorage.setItem(storeKey,JSON.stringify(state));return true}catch{toast('裝置無法儲存資料；請檢查瀏覽器設定。');return false}};
function toast(t){$('toast').textContent=t;$('toast').classList.remove('hidden');setTimeout(()=>$('toast').classList.add('hidden'),3000)}
function notice(id,t){$(id).textContent=t;$(id).classList.toggle('hidden',!t)}

const canon=name=>({'蔥':'青蔥','紅蘿蔔':'紅蘿蔔','胡蘿蔔':'紅蘿蔔','甘藍':'高麗菜','台斤':'斤'}[name.trim()]||name.trim());
const unitNorm=u=>u.trim()==='台斤'?'斤':u.trim();
const priceKey=(n,u)=>key(canon(n),unitNorm(u));
const product=n=>catalog.find(c=>c.name===canon(n));
const volatile=n=>['生鮮蔬菜','水果類','水產海鮮類'].includes(product(n)?.category);
const present=v=>v!==''&&v!=null&&Number.isFinite(Number(v))&&Number(v)>=0;
const num=v=>present(v)?Number(v):0;
const money=n=>Math.round((n+Number.EPSILON)*100)/100;
const hasPrice=r=>present(r.price);
function seedPrices(){
 const seen=new Map(); for(const c of catalog){
  const g=window.PRICE_GROUPS[c.sub], peers=(window.CATALOG||[]).filter(x=>x.category===c.category&&x.sub===c.sub), i=peers.findIndex(x=>x.name===c.name);
  let unit=g?.[0]||'斤', value=g?.[1][i]??50;
  if(c.category==='水產海鮮類'&&c.sub==='其他')value=[160,100,100,60,160][i]||100;
  if(c.name==='海帶芽'){unit='包';value=45} if(c.name==='豆漿'){unit='瓶';value=35}
  if(['香菇','木耳','洋菇'].includes(c.name)){unit='斤';value={香菇:130,木耳:70,洋菇:120}[c.name]}
  if(!state.prices.some(p=>priceKey(p.name,p.unit)===priceKey(c.name,unit))&&!state.prices.some(p=>canon(p.name)===c.name)){
   state.prices.push({name:c.name,unit,value,demo:true,updatedAt:new Date().toISOString(),history:[]});
  }
 }
}
for(const p of state.prices){p.name=canon(p.name);p.unit=unitNorm(p.unit);p.history=Array.isArray(p.history)?p.history:[];if(p.demo===undefined)p.demo=false}
state.prices=[...new Map(state.prices.map(p=>[priceKey(p.name,p.unit),p])).values()];
seedPrices();
const records=n=>state.prices.filter(p=>canon(p.name)===canon(n));
const priceRecord=(name,unit)=>state.prices.find(p=>priceKey(p.name,p.unit)===priceKey(name,unit));
const unitPrice=(name,unit)=>priceRecord(name,unit)?.value??'';
const weightUnit=u=>['斤','公斤','兩','公克','克'].includes(unitNorm(u));
const convert=(qty,from,to)=>{const kg={斤:.6,公斤:1,兩:.0375,公克:.001,克:.001};return kg[unitNorm(from)]&&kg[unitNorm(to)]?money(Number(qty)*kg[unitNorm(from)]/kg[unitNorm(to)]):null};
function setPrice(name,unit,value){
 name=canon(name);unit=unitNorm(unit);let p=priceRecord(name,unit),t=new Date().toISOString();
 if(p){if(p.value!==value||p.demo){p.history.push({value:p.value,at:p.updatedAt,demo:!!p.demo});p.value=value;p.updatedAt=t;p.demo=false}}
 else state.prices.push({name,unit,value,updatedAt:t,demo:false,history:[]});
}
const stamp=at=>at?new Date(at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'初始示範／舊資料（無時間）';
const blank=()=>({name:'',qty:'',unit:'',billUnit:'',billQty:'',price:'',actualQty:'',actualPrice:'',unitPending:false,unparsed:false,original:'',demoPrice:false});
function applyCatalog(r,manualDefault=false){
 let ps=records(r.name), exact=priceRecord(r.name,r.unit), def=exact||ps.find(p=>weightUnit(p.unit))||ps[0];
 if(!r.unit&&manualDefault&&def){r.unit=def.unit;r.unitPending=false}
 if(!r.unit&&def){r.unit=def.unit;r.unitPending=true}
 r.billUnit=exact?.unit||def?.unit||r.unit;
 r.price=def?.value??'';r.demoPrice=!!def?.demo;
 r.billQty=r.unit===r.billUnit? r.qty : (convert(r.qty,r.unit,r.billUnit)??'');
 r.actualQty='';r.actualPrice='';
}
function normalizeLine(r){return {...blank(),...r,name:canon(r.name),unit:unitNorm(r.unit||''),billUnit:r.billUnit||unitNorm(r.unit||''),billQty:r.billQty??r.qty,unitPending:!r.unit||!!r.unitPending}}
for(const o of state.orders){o.lines=o.lines.map(normalizeLine);o.contact??='';o.payment??='unpaid';o.received??=0;o.pickup??='';o.address??='';o.payments??=[];o.demo??=false}
function parseOrder(text){
 const lines=text.normalize('NFKC').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 let customer='',rows=[];
 if(lines.length&&!/\d/.test(lines[0]))customer=lines.shift().replace(/^(客戶|店家)\s*[:：]?\s*/,'');
 for(const line of lines){
  const m=line.match(/^(.+?)\s*[:：xX×]?\s*(\d+(?:\.\d+)?)(?:\s*)([^\d\s].*)?$/);
  if(!m){rows.push({...blank(),name:line,original:line,unparsed:true});continue}
  let r={...blank(),name:canon(m[1].trim().replace(/[：:xX×\s]+$/,'')),qty:m[2],unit:unitNorm(m[3]||''),original:line};
  applyCatalog(r);rows.push(r);
 }
 return {customer,rows};
}
const estimated=r=>!r.unitPending&&r.unit&&r.billUnit&&present(r.billQty)&&hasPrice(r)?money(num(r.billQty)*num(r.price)):null;
const settled=r=>!r.unitPending&&r.unit&&r.billUnit&&present(r.actualQty)&&present(r.actualPrice)?money(num(r.actualQty)*num(r.actualPrice)):null;
const dueLine=r=>settled(r)??estimated(r);
const needsReview=r=>r.unitPending||!r.unit||!r.billUnit||dueLine(r)===null||((volatile(r.name)||r.unit!==r.billUnit)&&settled(r)===null);
const total=lines=>money(lines.reduce((s,r)=>s+(estimated(r)??0),0));
const due=lines=>money(lines.reduce((s,r)=>s+(dueLine(r)??0),0));
const unresolved=o=>o.lines.some(needsReview);
const remaining=o=>money(Math.max(0,due(o.lines)-num(o.received)));
const paymentLabel=o=>({unpaid:'未繳費',partial:'部分繳費',paid:'已繳費'}[o.payment]||'待確認');
function updateMetrics(){
 $('todayCount').textContent=state.orders.filter(o=>o.entryDate===TODAY).length;
 $('tomorrowCount').textContent=state.orders.filter(o=>o.delivery===TOMORROW&&!o.done).length;
 $('pendingCount').textContent=state.orders.flatMap(o=>o.lines).filter(r=>r.unitPending||!r.unit).length;
}
function updateTotal(){
 $('lineCount').textContent=draft.length+' 筆';$('draftTotal').textContent='NT$ '+format(total(draft));$('draftDue').textContent='NT$ '+format(due(draft));$('draftDueHint').textContent=draft.some(needsReview)?'仍有待確認品項，金額為暫估':'品項已核對；實收另行登錄';
}
function rowWarning(r){
 const notes=[];
 if(r.unparsed)notes.push('無法辨識，請核對原文：'+r.original);
 if(r.unitPending||!r.unit)notes.push('原單缺單位；請確認建議單位');
 if(r.billUnit&&r.unit!==r.billUnit)notes.push('訂購與計價單位不同：'+(weightUnit(r.unit)&&weightUnit(r.billUnit)?'已換算，仍請核對':'請填實際秤重（'+r.billUnit+'）'));
 if(!present(r.price))notes.push('尚未設定售價');
 if(r.demoPrice)notes.push('目錄示範售價，非實際店價');
 if(volatile(r.name)&&settled(r)===null)notes.push('浮動菜價／果價／水產：出貨前確認價格及實際數量');
 return notes;
}
const field=(r,f,label,attrs='')=>'<label>'+label+'<input data-field="'+f+'" value="'+enc(r[f])+'" '+attrs+'></label>';
function renderDraft(){
 $('draftRows').innerHTML=draft.length?draft.map((r,i)=>'<div class="draft-row" data-row="'+i+'"><div class="line-fields">'+field(r,'name','品項','list="products" placeholder="品項"')+field(r,'qty','訂購數量','type="number" min=".01" step="any"')+field(r,'unit','訂購單位','list="units" placeholder="待確認" class="'+(r.unitPending||!r.unit?'warn-input':'')+'"')+field(r,'price','預估單價（元／'+enc(r.billUnit||'單位')+'）','type="number" min="0" step=".01" placeholder="未設定"')+'<button class="remove" data-remove="'+i+'" aria-label="刪除品項">×</button></div><div class="settle-fields">'+field(r,'billUnit','計價單位','list="units"')+field(r,'billQty','預估計價量','type="number" min="0" step="any" placeholder="待秤重"')+field(r,'actualQty','實際計價量','type="number" min="0" step="any" placeholder="出貨時填"')+field(r,'actualPrice','實際單價（元）','type="number" min="0" step=".01" placeholder="出貨時填"')+'</div><div class="line-status"><span class="line-amount">預估 '+(estimated(r)===null?'待確認':'NT$ '+format(estimated(r)))+'｜結算 '+(settled(r)===null?'待確認':'NT$ '+format(settled(r)))+'</span>'+(r.unitPending&&r.unit?'<button class="secondary" data-confirm-unit="'+i+'">確認單位 '+enc(r.unit)+'</button>':'')+'<button class="secondary" data-price-check="'+i+'">核對現價</button><button class="secondary" data-settle="'+i+'">以目前數量／單價結算</button></div><p class="line-warning '+(rowWarning(r).length?'':'hidden')+'">'+rowWarning(r).map(enc).join('；')+'</p></div>').join(''):'<div class="empty">目前沒有品項，貼上訊息或手動新增。</div>';
 updateTotal();
}
function changeRow(e){
 const row=e.target.closest('[data-row]'),f=e.target.dataset.field;if(!row||!f)return;
 const r=draft[Number(row.dataset.row)];r[f]=e.target.value;
 if(f==='name'){r.name=canon(r.name);applyCatalog(r,true)}
 if(f==='unit'){r.unit=unitNorm(r.unit);r.unitPending=!r.unit;applyCatalog(r)}
 if(f==='qty'){if(Number(r.qty)>0)r.unparsed=false;r.billQty=r.unit===r.billUnit?r.qty:convert(r.qty,r.unit,r.billUnit)??''}
 if(f==='billUnit'){r.billUnit=unitNorm(r.billUnit);r.billQty=r.unit===r.billUnit?r.qty:convert(r.qty,r.unit,r.billUnit)??'';const p=priceRecord(r.name,r.billUnit);r.price=p?.value??'';r.demoPrice=!!p?.demo}
 if(f==='price')r.demoPrice=false;
 if(['name','unit','billUnit'].includes(f)){for(const k of ['name','unit','billUnit','billQty','price','actualQty','actualPrice']){const el=row.querySelector('[data-field='+k+']');if(el)el.value=r[k]}row.querySelector('[data-field=price]').parentElement.firstChild.textContent='預估單價（元／'+(r.billUnit||'單位')+'）';row.querySelector('[data-field=unit]').classList.toggle('warn-input',r.unitPending||!r.unit);row.querySelector('.line-amount').textContent='預估 '+(estimated(r)===null?'待確認':'NT$ '+format(estimated(r)))+'｜結算 '+(settled(r)===null?'待確認':'NT$ '+format(settled(r)));row.querySelector('.line-warning').textContent=rowWarning(r).join('；');row.querySelector('.line-warning').classList.toggle('hidden',!rowWarning(r).length);const confirmButton=row.querySelector('[data-confirm-unit]');if(confirmButton&&!r.unitPending)confirmButton.remove();updateTotal()}else{row.querySelector('[data-field=billQty]').value=r.billQty;row.querySelector('.line-warning').textContent=rowWarning(r).join('；');row.querySelector('.line-warning').classList.toggle('hidden',!rowWarning(r).length);updateTotal()}
}
$('draftRows').addEventListener('change',changeRow);
$('draftRows').addEventListener('input',e=>{const row=e.target.closest('[data-row]'),f=e.target.dataset.field;if(!row||!f||['name','unit','billUnit'].includes(f))return;const r=draft[Number(row.dataset.row)];r[f]=e.target.value;if(f==='qty'&&r.unit===r.billUnit)r.billQty=r.qty;if(f==='price')r.demoPrice=false;updateTotal();row.querySelector('.line-amount').textContent='預估 '+(estimated(r)===null?'待確認':'NT$ '+format(estimated(r)))+'｜結算 '+(settled(r)===null?'待確認':'NT$ '+format(settled(r)))});
$('draftRows').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.remove!==undefined){draft.splice(Number(b.dataset.remove),1);renderDraft();return}
 let i=b.dataset.confirmUnit??b.dataset.priceCheck??b.dataset.settle;if(i===undefined)return;let r=draft[Number(i)];
 if(b.dataset.confirmUnit!==undefined){r.unitPending=false}
 if(b.dataset.priceCheck!==undefined){let p=priceRecord(r.name,r.billUnit);if(!p){toast('目錄沒有此計價單位的售價');return}if(confirm('目前目錄售價 '+format(p.value)+' 元／'+p.unit+(p.demo?'（示範價格）':'')+'。帶入實際單價？'))r.actualPrice=p.value}
 if(b.dataset.settle!==undefined){if(!r.unit||r.unitPending||!present(r.billQty)||!hasPrice(r)){toast('請先確認單位、計價量與單價；顆數訂單須先秤重');return}r.actualQty=r.billQty;r.actualPrice=r.price}
 renderDraft();
});
const addRow=()=>{draft.push(blank());renderDraft();$('draftRows').lastElementChild?.querySelector('input')?.focus()};
$('manual').onclick=addRow;$('addRow').onclick=addRow;
let demoDraft=false;
function clearDraft(){draft=[];editId=null;demoDraft=false;for(const id of ['customer','message','contact','payment','received','paidDate','pickup','address'])$(id).value='';$('delivery').value=TOMORROW;$('source').value='訊息';$('save').textContent='儲存訂單';notice('saveNote','');notice('parseNote','');renderDraft()}
$('clear').onclick=()=>{if(!draft.length||confirm('清空目前草稿？'))clearDraft()};
$('sample').onclick=()=>{if(draft.length&&!confirm('帶入範例並取代目前草稿？'))return;clearDraft();demoDraft=true;$('contact').value='示範聯絡方式';$('payment').value='unpaid';$('message').value='範例店家 A\n蔥 5斤\n白蘿蔔 2斤\n香菜 3斤\n油麵 5\n陽春麵 5\n菠菜 5斤\n高麗菜 3顆';$('parse').click()};
$('parse').onclick=()=>{
 if(!$('message').value.trim()){notice('parseNote','請先貼上訊息。');return}
 if(draft.length&&!confirm('重新辨識會取代目前品項，確定繼續？'))return;
 const p=parseOrder($('message').value);if(p.customer)$('customer').value=p.customer;draft=p.rows;renderDraft();
 const missing=draft.filter(x=>x.unitPending||!x.unit||x.unparsed).length;
 notice('parseNote','已辨識 '+draft.length+' 筆品項。'+(missing?' '+missing+' 筆缺單位或需人工確認。':'請核對內容後儲存。'));
};
$('payment').onchange=()=>{if($('payment').value==='unpaid'){$('received').value='0';$('paidDate').value=''}else{$('paidDate').value=$('paidDate').value||TODAY;if($('payment').value==='paid'&&!present($('received').value))$('received').value=due(draft)}};
$('received').oninput=()=>{if(num($('received').value)>0&&!$('paidDate').value)$('paidDate').value=TODAY};
const viewInfo={entry:['新增訂單','貼上訊息或手動登錄電話訂單，確認再儲存。'],orders:['訂單紀錄','追蹤出貨、計價與收款，保留原始訂單。'],summary:['每日備貨','整合各客戶品項，清楚知道需要備多少貨。'],prices:['售價設定','設定售價並查看商品的價格異動歷程。'],finance:['財務儀表板','將訂單轉換成營收、待收與收款趨勢。']};
function switchView(v){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('hidden',x.id!==v));document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.view===v));$('heading').textContent=viewInfo[v][0];$('subtitle').textContent=viewInfo[v][1];$('sample').classList.toggle('hidden',v!=='entry');renderAll();window.scrollTo(0,0)}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
function openDetail(title,html){$('dialogHeading').textContent=title;$('dialogContent').innerHTML=html;if(!$('detailDialog').open)$('detailDialog').showModal()}
$('closeDialog').onclick=()=>$('detailDialog').close();
function orderRows(orders){return orders.length?'<div class="line-list"><table><thead><tr><th>客戶／出貨</th><th>品項</th><th>應收／收款</th><th>操作</th></tr></thead><tbody>'+orders.map(o=>'<tr><td>'+enc(o.customer)+'<small><br>'+enc(o.delivery)+'</small></td><td>'+o.lines.map(r=>enc(r.name)+' '+format(r.qty)+' '+enc(r.unit||'待確認')).join('<br>')+'</td><td>NT$ '+format(due(o.lines))+'<br>'+paymentLabel(o)+'</td><td><button class="secondary" data-open-order="'+enc(o.id)+'">開啟</button></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">目前沒有符合的訂單。</div>'}
document.querySelectorAll('[data-metric]').forEach(b=>b.onclick=()=>{
 const m=b.dataset.metric, orders=state.orders.filter(o=>m==='today'?o.entryDate===TODAY:m==='tomorrow'?o.delivery===TOMORROW&&!o.done:o.lines.some(r=>r.unitPending||!r.unit));
 const selected=m==='pending'?orders.map(o=>({...o,lines:o.lines.filter(r=>r.unitPending||!r.unit)})):orders;
 openDetail({today:'今日接單統整',tomorrow:'明日出貨統整',pending:'待確認單位明細'}[m],'<div class="summary-grid"><div>訂單<strong>'+orders.length+'</strong></div><div>'+ (m==='pending'?'待確認品項':'目前應收（含暫估）')+'<strong>'+(m==='pending'? selected.flatMap(o=>o.lines).length:'NT$ '+format(orders.reduce((s,o)=>s+due(o.lines),0)))+'</strong></div></div>'+orderRows(selected));
});
$('dialogContent').onclick=e=>{const b=e.target.closest('[data-open-order]');if(b){$('detailDialog').close();editOrder(state.orders.find(o=>o.id===b.dataset.openOrder))}};
$('save').onclick=()=>{
 const customer=$('customer').value.trim(),delivery=$('delivery').value,contact=$('contact').value.trim(),payment=$('payment').value,received=num($('received').value),paidDate=$('paidDate').value;
 if(!customer||!delivery||!contact||!payment||!draft.length){notice('saveNote','請填寫客戶名稱、聯絡方式、繳費狀態、出貨日期及至少一個品項。');return}
 const lines=draft.map(normalizeLine);
 if(lines.some(r=>!r.name||!present(r.qty)||num(r.qty)<=0||r.unparsed||['price','billQty','actualQty','actualPrice'].some(f=>r[f]!==''&&!present(r[f])))){notice('saveNote','請確認品項、數量及價格（數量須大於零、價格及計價量不得為負）。');return}
 const d=due(lines),incomplete=lines.some(needsReview);
 if(($('received').value!==''&&!present($('received').value))||(payment==='unpaid'&&received!==0)||(payment!=='unpaid'&&(!received||!paidDate))||paidDate>TODAY){notice('saveNote','請核對繳費狀態、實收金額與收款日；收款日不可晚於今天。');return}
 if(!incomplete&&payment==='paid'&&received<d||!incomplete&&payment==='partial'&&received>=d){notice('saveNote','繳費狀態與結算應收金額不一致，請核對。');return}
 if(!editId&&state.orders.some(o=>o.customer===customer&&o.delivery===delivery)&&!confirm('同一店家同一天已有訂單。確定這是另加的訂單，而非更正或重複訊息？')){notice('saveNote','若為更正，請到訂單紀錄編輯原訂單。');return}
 let reminders=lines.filter(r=>needsReview(r)||r.demoPrice||priceRecord(r.name,r.billUnit)?.value!==r.price).map(r=>r.name+'：'+(rowWarning(r).join('；')||'目錄單價可能已變更'));
 if(!confirm('儲存前核對：\n預估應收 NT$ '+format(total(lines))+'；結算／暫估 NT$ '+format(d)+'；實收 NT$ '+format(received)+'。\n'+(reminders.length?'注意下列品項，出貨前請再次核價、秤重或確認單位：\n'+reminders.join('\n'):'目前無待確認品項。')+'\n確定儲存？'))return;
 const old=state.orders.find(o=>o.id===editId),payments=[...(old?.payments||[])],delta=money(received-num(old?.received)),eventDate=paidDate||TODAY;
 if(delta!==0)payments.push({date:eventDate,amount:delta,at:new Date().toISOString()});
 const order={id:editId||Date.now().toString(36)+Math.random().toString(36).slice(2),customer,delivery,contact,payment,received,paidDate,payments,pickup:$('pickup').value,address:$('address').value,source:$('source').value,entryDate:old?.entryDate||TODAY,original:$('message').value,lines:lines.map(r=>({...r,qty:Number(r.qty),price:hasPrice(r)?Number(r.price):''})),done:!!old?.done&&!incomplete,demo:old?.demo||demoDraft};
 const before=state.orders.slice();if(editId)state.orders=state.orders.map(o=>o.id===editId?order:o);else state.orders.push(order);
 if(!persist()){state.orders=before;return}clearDraft();$('orderDate').value=delivery;$('summaryDate').value=delivery;$('orderFilter').value='';switchView('orders');toast(incomplete?'已儲存：出貨前請核對待確認項目':'訂單已儲存');
};
function filteredOrders(){let d=$('orderDate').value,q=$('orderSearch').value.trim().toLowerCase(),f=$('orderFilter').value;return state.orders.filter(o=>(!d||o.delivery===d)&&(!q||[o.customer,...o.lines.map(r=>r.name)].some(s=>s.toLowerCase().includes(q)))&&(!f||f==='unpaid'&&(remaining(o)>0||o.payment!=='paid')||f==='pending'&&unresolved(o)||f==='done'&&o.done))}
function renderOrders(){const orders=filteredOrders();$('orderList').innerHTML=orders.length?orders.map(o=>{
 const pending=o.lines.filter(r=>r.unitPending||!r.unit).length, review=unresolved(o);
 return '<article class="order-card"><div class="order-top"><h3>'+enc(o.customer)+(o.demo?' <span class="tag">示範</span>':'')+'</h3><span class="chip '+(review?'warn':'')+'">'+(o.done?'已出貨':pending?'待確認 '+pending+' 筆':review?'待核價／秤重':'待備貨')+'</span></div><div class="order-meta">出貨 '+enc(o.delivery)+' · '+enc(o.source)+' · '+o.lines.length+' 個品項'+(o.pickup?' · 取貨 '+enc(o.pickup):'')+'<br>聯絡：'+enc(o.contact||'待補填')+(o.address?' · '+enc(o.address):'')+'</div><div class="order-detail">'+o.lines.map(r=>enc(r.name)+'　'+format(r.qty)+' '+enc(r.unit||'（待確認）')+(r.unitPending?'（待確認）':'')+(r.unit!==r.billUnit?' → 按 '+enc(r.billUnit)+' 計價':'')+(settled(r)!==null?' · 結算 NT$ '+format(settled(r))+'（'+format(r.actualQty)+' '+enc(r.billUnit)+' × '+format(r.actualPrice)+'）':estimated(r)!==null?' · 預估 NT$ '+format(estimated(r)):' · 待核價')).join('<br>')+'</div><div class="order-finance"><div>預估應收<strong>NT$ '+format(total(o.lines))+'</strong></div><div>'+(review?'暫估應收':'結算應收')+'<strong>NT$ '+format(due(o.lines))+'</strong></div><div>'+paymentLabel(o)+'／實收<strong>NT$ '+format(o.received)+'</strong>待收 '+format(remaining(o))+'</div></div><div class="order-btns"><button class="secondary" data-edit="'+enc(o.id)+'">編輯／結算／收款</button><button class="secondary" data-done="'+enc(o.id)+'">'+(o.done?'標為待出貨':'標為已出貨')+'</button><button class="secondary" data-delete="'+enc(o.id)+'">刪除</button></div></article>'
 }).join(''):'<div class="empty">這天還沒有符合條件的訂單。</div>'}
function editOrder(o){if(!o)return;if(draft.length&&!confirm('取代尚未儲存的草稿？'))return;editId=o.id;demoDraft=!!o.demo;draft=o.lines.map(normalizeLine);for(const[id,value]of Object.entries({customer:o.customer,delivery:o.delivery,source:o.source,message:o.original||'',contact:o.contact,payment:o.payment,received:o.received,paidDate:o.paidDate||'',pickup:o.pickup,address:o.address}))$(id).value=value??'';$('save').textContent='更新原訂單';notice('parseNote','正在編輯已儲存訂單。原預估單價保留，請於實際計價欄位更正。');renderDraft();switchView('entry')}
$('orderList').onclick=e=>{const b=e.target.closest('button');if(!b)return;const id=b.dataset.edit||b.dataset.done||b.dataset.delete;const o=state.orders.find(x=>x.id===id);if(!o)return;
 if(b.dataset.edit)editOrder(o);
 else if(b.dataset.done){if(!o.done&&unresolved(o)){toast('出貨前須確認單位、價格及實際秤重。');return}o.done=!o.done;persist();renderAll()}
 else if(b.dataset.delete&&confirm('確定刪除這張訂單？同時移除其收款紀錄。')){state.orders=state.orders.filter(x=>x.id!==id);persist();renderAll()}
};
function summarize(orders,q=''){
 const map=new Map();
 for(const o of orders)for(const [index,r] of o.lines.entries()){if(q&&!r.name.toLowerCase().includes(q.toLowerCase()))continue;
 const k=r.unit&&!r.unitPending?key(r.name,r.unit):JSON.stringify([o.id,index]);if(!map.has(k))map.set(k,{name:r.name,unit:r.unit,qty:0,customers:new Set(),pending:!r.unit||r.unitPending,details:[]});
 const item=map.get(k);item.qty+=Number(r.qty);item.customers.add(o.customer);item.details.push(o.customer+' '+format(r.qty));}
 return [...map.values()].sort((a,b)=>Number(a.pending)-Number(b.pending)||a.name.localeCompare(b.name,'zh-Hant'));
}
function summaryData(){return summarize(state.orders.filter(o=>!$('summaryDate').value||o.delivery===$('summaryDate').value),$('summarySearch').value.trim())}
function renderSummary(){const rows=summaryData();$('summaryList').innerHTML=rows.length?'<div class="line-list"><table><thead><tr><th>品項</th><th>總數量</th><th>客戶明細</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+enc(r.name)+'</td><td><strong>'+format(r.qty)+'</strong> '+enc(r.unit||'')+(r.pending?' <span class="chip warn">待確認單位</span>':'')+'</td><td>'+r.details.map(enc).join('<br>')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">此出貨日尚無符合條件的訂單。</div>'}
// 大市場叫貨單：只複製訂購需求總量，不傳送任何客戶或收款資料。
let procurementSignature='';
function procurementData(){
 const date=$('summaryDate').value, scope=$('procScope').value;
 const orders=state.orders.filter(o=>o.delivery===date&&(scope==='all'||!o.done));
 const rows=summarize(orders);
 return {date,scope,rows,signature:JSON.stringify([date,scope,$('procSupplier').value,$('procNote').value,orders.map(o=>[o.id,o.done,o.lines.map(r=>[r.name,r.qty,r.unit,r.unitPending])])])}
}
function markProcStale(){
 if(!procurementSignature)return;
 if(procurementData().signature!==procurementSignature){$('copyProc').disabled=true;$('procStatus').textContent='出貨日、叫貨條件或訂單已有變動，請重新產生叫貨單後再複製。';$('procStatus').classList.add('warning-text')}
}
$('generateProc').onclick=()=>{
 const d=procurementData();if(!d.date){toast('請先選定出貨日期');return}
 const valid=d.rows.filter(r=>!r.pending&&r.unit),missing=d.rows.filter(r=>r.pending||!r.unit);
 if($('procText').value&&procurementSignature&&$('procText').dataset.edited==='true'&&!confirm('重新產生會取代目前自行調整的叫貨文字，確定繼續？'))return;
 const supplier=$('procSupplier').value.trim(),note=$('procNote').value.trim();
 $('procText').value=valid.length?['上青果菜行｜'+d.date+' 叫貨單',...(supplier?['供應商：'+supplier]:[]),'',...valid.map(r=>r.name+' '+format(r.qty)+r.unit),...(note?['','備註：'+note]:[])].join('\n'):'';
 $('procText').dataset.edited='false';procurementSignature=d.signature;
 $('procStatus').classList.remove('warning-text');$('procStatus').textContent=valid.length?'已彙整 '+valid.length+' 個品項／單位，可調整數量後複製。':'當日沒有已確認單位的叫貨品項。';
 notice('procMissing',missing.length?'尚有 '+missing.length+' 筆未確認單位，未加入叫貨單：'+missing.map(r=>r.name+' '+format(r.qty)+(r.unit?'（建議 '+r.unit+'）':'')).join('、')+'。請回訂單紀錄確認再產生。':'');
 $('copyProc').disabled=!valid.length;
};
for(const id of ['summaryDate','procScope','procSupplier','procNote'])$(id).addEventListener('input',markProcStale);
$('procText').addEventListener('input',()=>{$('procText').dataset.edited='true';$('copyProc').disabled=!$('procText').value.trim()||!procurementSignature||procurementData().signature!==procurementSignature});
$('copyProc').onclick=async()=>{
 if(!procurementSignature||procurementData().signature!==procurementSignature){markProcStale();return}
 let val=$('procText').value.trim();if(!val){toast('請先產生叫貨單');return}
 try{await navigator.clipboard.writeText(val);toast('已複製叫貨文字，請貼到供應商 LINE。')}catch{
  $('procText').focus();$('procText').select();$('procText').setSelectionRange(0,$('procText').value.length);
  if(document.execCommand('copy'))toast('已複製叫貨文字');else toast('文字已選取，請手動複製。');
 }
};
// 常改售價清單以品項 + 計價單位為識別，獨立於訂單與正式售價。
const leafyNames=[...new Set(catalog.filter(p=>p.sub==='葉菜類').map(p=>p.name))];
const initialQuickPins=()=>leafyNames.flatMap(name=>{
 const existing=state.prices.filter(p=>p.name===name);
 return existing.length?existing.map(p=>({name,unit:p.unit})):[{name,unit:'斤'}];
});
if(!Array.isArray(state.quickPins))state.quickPins=initialQuickPins();
const quickDraft=new Map();
function quickKey(p){return priceKey(p.name,p.unit)}
function quickChanges(){
 return state.quickPins.flatMap(p=>{
  const k=quickKey(p),v=quickDraft.get(k);
  return v!==undefined&&v.trim()!==''&&Number(v)!==unitPrice(p.name,p.unit)?[{...p,value:v}]:[];
 });
}
function updateQuickPending(){
 const n=quickChanges().length;
 $('quickPending').textContent=n?n+' 項待儲存':'尚未修改';
 $('saveQuick').disabled=!n;
}
function renderQuick(){
 $('quickCount').textContent=state.quickPins.length+' 項';
 $('quickRows').innerHTML=state.quickPins.length?state.quickPins.map((p,i)=>{
  const current=unitPrice(p.name,p.unit),k=quickKey(p),v=quickDraft.has(k)?quickDraft.get(k):current;
  return '<article class="quick-row"><div class="quick-label"><strong>'+enc(p.name)+'</strong><span class="quick-unit">'+enc(p.unit)+'</span><button type="button" class="unpin" data-unpin="'+i+'" aria-label="移出常改清單：'+enc(p.name+' '+p.unit)+'">移出</button></div><label class="quick-input">新售價（元／'+enc(p.unit)+'）<input aria-label="'+enc(p.name+' 每'+p.unit+'售價')+'" data-quick="'+i+'" type="number" min="0" step=".01" inputmode="decimal" placeholder="未設定" value="'+enc(v)+'"></label><small>目前售價：'+(current===''?'未設定':'NT$ '+format(current))+'</small></article>';
 }).join(''):'<div class="empty">清單尚無品項，請加入常改價的商品。</div>';
 updateQuickPending();
}
$('quickRows').addEventListener('input',e=>{
 if(e.target.dataset.quick===undefined)return;
 const p=state.quickPins[Number(e.target.dataset.quick)];if(!p)return;
 const k=quickKey(p),v=e.target.value,cur=unitPrice(p.name,p.unit);
 if(v===String(cur))quickDraft.delete(k);else quickDraft.set(k,v);
 updateQuickPending();
 notice('quickNote','');
});
$('quickRows').addEventListener('click',e=>{
 const b=e.target.closest('[data-unpin]');if(!b)return;
 const i=Number(b.dataset.unpin),p=state.quickPins[i];if(!p)return;
 const k=quickKey(p);if(quickDraft.get(k)?.trim()&&!confirm('移出清單會捨棄此品項尚未儲存的改價，確定？'))return;
 const before=state.quickPins.slice();state.quickPins.splice(i,1);
 if(!persist()){state.quickPins=before;return}
 quickDraft.delete(k);renderQuick();notice('quickNote','已移出常改清單，原售價仍保留。');
});
$('addQuick').onclick=()=>{
 const name=canon($('quickName').value),unit=unitNorm($('quickUnit').value);
 if(!name||!unit){notice('quickNote','請填寫品項與計價單位。');return}
 if(state.quickPins.some(p=>quickKey(p)===priceKey(name,unit))){notice('quickNote','此品項與單位已在常改清單中。');return}
 state.quickPins.push({name,unit});
 if(!persist()){state.quickPins.pop();return}
 $('quickName').value='';$('quickUnit').value='';renderQuick();populateDatalist();notice('quickNote','已加入常改清單。');
};
$('saveQuick').onclick=()=>{
 const changes=quickChanges();
 if(!changes.length){notice('quickNote','沒有需要儲存的改價。');return}
 if(changes.some(p=>!Number.isFinite(Number(p.value))||Number(p.value)<0)||Array.from($('quickRows').querySelectorAll('input')).some(el=>el.validity.badInput||el.validity.stepMismatch)){
  notice('quickNote','請確認新售價是非負數，且最多兩位小數。');return
 }
 const before=structuredClone(state.prices);
 for(const p of changes){
  const old=state.prices.find(x=>key(x.name,x.unit)===key(p.name,p.unit));
  setPrice(p.name,p.unit,Number(p.value));
 }
 if(!persist()){state.prices=before;return}
 quickDraft.clear();renderQuick();renderPrices();populateDatalist();renderCatalog();
 notice('quickNote','已更新 '+changes.length+' 項售價。既有訂單成交單價不變。');
};
function downloadCSV(name,rows){
 const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function renderPrices(){
 const q=$('priceSearch').value.trim();let rows=state.prices.filter(p=>!q||p.name.includes(canon(q)));
 $('priceList').innerHTML=rows.length?'<div class="line-list price-list-wrap"><table><thead><tr><th>品項</th><th>單位</th><th>售價</th><th>修改時間</th><th>操作</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+enc(p.name)+(p.demo?' <small class="warning-text">示範</small>':'')+'</td><td>'+enc(p.unit)+'</td><td>NT$ '+format(p.value)+'</td><td>'+enc(stamp(p.updatedAt))+'</td><td><button class="secondary" data-price="'+state.prices.indexOf(p)+'">編輯</button></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">查無符合售價。</div>'
}
$('savePrice').onclick=()=>{
 const name=canon($('priceName').value),unit=unitNorm($('priceUnit').value),value=$('priceValue').value;
 if(!name||!unit||!present(value)){notice('priceNote','請輸入品項、單位及非負售價。');return}
 setPrice(name,unit,Number(value));if(persist()){notice('priceNote','已儲存並記錄異動歷程；既有訂單預估單價不會改變。');renderPrices();renderQuick();renderCatalog();populateDatalist()}
};
$('priceList').onclick=e=>{let b=e.target.closest('[data-price]');if(b){const p=state.prices[Number(b.dataset.price)];$('priceName').value=p.name;$('priceUnit').value=p.unit;$('priceValue').value=p.value;$('priceValue').focus();$('allPrices').scrollIntoView({behavior:'smooth'})}};
$('priceName').onchange=()=>{let p=records($('priceName').value)[0];if(p){$('priceUnit').value=p.unit;$('priceValue').value=p.value}};
function renderCatalog(){const q=$('catalogSearch').value.trim().toLowerCase();let rows=catalog.filter(r=>[r.name,r.category,r.sub].some(s=>s.toLowerCase().includes(q))||r.name===canon(q));$('catalogCount').textContent=rows.length+' 項';$('catalogList').innerHTML=rows.map(r=>{let p=records(r.name)[0];return '<button class="catalog-product" data-product="'+enc(r.name)+'">'+enc(r.name)+'<small>'+enc(r.category)+' · '+enc(r.sub)+'</small><small>'+(p?'NT$ '+format(p.value)+'／'+enc(p.unit)+(p.demo?'（示範）':''):'未設定')+'</small></button>'}).join('')||'<p>沒有符合的品項，可於上方新增售價。</p>'}
$('catalogList').onclick=e=>{const b=e.target.closest('[data-product]');if(!b)return;let ps=records(b.dataset.product);openDetail(b.dataset.product+'｜售價歷程','<p class="hint">純查看；不會更動售價或訂單。</p>'+ps.map(p=>'<div class="panel"><div class="panel-title"><h2>NT$ '+format(p.value)+'／'+enc(p.unit)+'</h2><span class="tag">'+(p.demo?'初始示範':'已設定')+'</span></div><p>最近修改：'+enc(stamp(p.updatedAt))+'</p><div class="price-history"><strong>歷次異動（新至舊）</strong>'+[...p.history].reverse().map(h=>'<p>'+enc(stamp(h.at))+' · NT$ '+format(h.value)+'／'+enc(p.unit)+(h.demo?'（示範）':'')+'</p>').join('')+(p.history.length?'':'<p>尚無過往改價紀錄。</p>')+'</div></div>').join(''))};
function populateDatalist(){$('products').innerHTML=[...new Set(catalog.map(r=>r.name).concat(['蔥'],state.prices.map(p=>p.name),state.quickPins.map(p=>p.name)))].map(n=>'<option value="'+enc(n)+'">').join('')}
function financeScope(o){let v=$('financeScope').value;return v==='all'||v==='demo'&&o.demo||v==='real'&&!o.demo}
function inRange(date){return (!$('financeStart').value||date>=$('financeStart').value)&&(!$('financeEnd').value||date<=$('financeEnd').value)}
function financeOrders(){return state.orders.filter(o=>financeScope(o)&&inRange(o.delivery))}
function financeEvents(){return state.orders.filter(financeScope).flatMap(o=>(o.payments||[]).filter(e=>inRange(e.date)).map(e=>({...e,customer:o.customer,demo:o.demo}))).sort((a,b)=>b.date.localeCompare(a.date)||b.at.localeCompare(a.at))}
const sum=(xs,fn)=>money(xs.reduce((s,x)=>s+fn(x),0));
const kpi=(label,v,note)=>'<div class="finance-kpi"><span>'+label+'</span><strong>'+v+'</strong><small>'+note+'</small></div>';
function table(headers,rows){return rows.length?'<div class="line-list"><table><thead><tr>'+headers.map(h=>'<th>'+enc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+enc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<div class="empty">範圍內尚無資料</div>'}
function renderFinance(){
 const os=financeOrders(),events=financeEvents(),est=sum(os,o=>total(o.lines)),receiv=sum(os,o=>due(o.lines)),cash=sum(os,o=>num(o.received)),outstanding=sum(os,remaining),unsettled=os.filter(unresolved).length;
 $('financeMetrics').innerHTML=kpi('預估應收','NT$ '+format(est),'保留接單時的價格與預估重量')+kpi('目前應收','NT$ '+format(receiv),unsettled+' 張尚未完成核價／秤重')+kpi('累計實收','NT$ '+format(cash),'所選出貨訂單目前已收到')+kpi('待收金額','NT$ '+format(outstanding),'逐張計算，不以超收抵其他訂單')+kpi('期間入帳','NT$ '+format(sum(events,e=>e.amount)),'依收款日期，包含調整／退款')+kpi('訂單數',''+os.length,os.filter(o=>o.done).length+' 張已出貨');
 const byDate=new Map();for(const o of os){let v=byDate.get(o.delivery)||{due:0,cash:0};v.due+=due(o.lines);v.cash+=num(o.received);byDate.set(o.delivery,v)}
 let dates=[...byDate.entries()].sort((a,b)=>a[0].localeCompare(b[0])),max=Math.max(1,...dates.flatMap(([d,v])=>[v.due,v.cash]));
 $('financeChart').innerHTML=dates.length?'<p class="hint">🟩 目前應收　🟨 累計實收（按出貨日）</p>'+dates.map(([d,v])=>'<div class="bar-row"><strong>'+enc(d.slice(5))+'</strong><div class="bar-pair"><div class="bar-track"><div class="bar" style="width:'+v.due/max*100+'%"></div><span class="bar-label">'+format(v.due)+'</span></div><div class="bar-track"><div class="bar receipt" style="width:'+v.cash/max*100+'%"></div><span class="bar-label">'+format(v.cash)+'</span></div></div></div>').join(''):'<div class="empty">儲存訂單後，這裡會顯示趨勢。亦可帶入營運示範資料。</div>';
 const byCustomer=new Map(),byCategory=new Map();for(const o of os){let k=o.customer+(o.demo?'（示範）':'');let v=byCustomer.get(k)||{due:0,cash:0,remain:0,pending:0};v.due+=due(o.lines);v.cash+=num(o.received);v.remain+=remaining(o);v.pending+=unresolved(o)?1:0;byCustomer.set(k,v);for(const r of o.lines){let c=product(r.name)?.category||'其他';byCategory.set(c,(byCategory.get(c)||0)+(dueLine(r)??0))}}
 $('financeCustomers').innerHTML=table(['客戶','目前應收','待收','待結算'],[...byCustomer.entries()].sort((a,b)=>b[1].remain-a[1].remain).map(([k,v])=>[k,format(v.due),format(v.remain),v.pending+' 張']));
 $('financeCategories').innerHTML=table(['分類','目前應收','占比'],[...byCategory.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k,'NT$ '+format(v),receiv?(v/receiv*100).toFixed(1)+'%':'—']));
 $('financePayments').innerHTML=table(['收款日','客戶','金額'],events.map(e=>[e.date,e.customer+(e.demo?'（示範）':''),(e.amount<0?'−':'')+'NT$ '+format(Math.abs(e.amount))]));
}
function addDemo(skipConfirm=false){
 if(!skipConfirm&&state.orders.some(o=>o.id.startsWith('demo-finance-'))){if(!confirm('重新帶入展示資料？只會取代先前自動建立的示範訂單，不影響其他訂單。'))return}
 state.orders=state.orders.filter(o=>!o.id.startsWith('demo-finance-'));
 const shops=['範例早餐店','範例小吃部','範例餐館','範例自助餐'],products=['高麗菜','青蔥','菠菜','五花肉','油麵','雞蛋','白蘿蔔','餅乾'];
 for(let i=0;i<12;i++){
  const date=i<2?TOMORROW:localDate(-Math.floor((i-2)/2)),lines=[0,1,2].map((_,j)=>{let n=products[(i+j*2)%products.length],p=records(n)[0],qty=((i+j)%5)+2;let r={...blank(),name:n,unit:p.unit,billUnit:p.unit,qty,billQty:qty,price:p.value,demoPrice:true};if(i>1&&i%4!==0){r.actualQty=qty;r.actualPrice=p.value+(volatile(n)?(i%3)*5:0)}if(i===0&&j===1){r.unitPending=true}return r});
  const d=due(lines),received=i<2||i%3===0?0:i%3===1?money(d*.6):d;
  state.orders.push({id:'demo-finance-'+i,demo:true,customer:shops[i%4],contact:'示範聯絡方式',source:i%2?'電話':'訊息',delivery:date,entryDate:i<2?TODAY:date,pickup:'',address:'',original:'',lines,done:i>1&&lines.every(r=>!needsReview(r)),payment:received===0?'unpaid':received<d?'partial':'paid',received,paidDate:received?date:'',payments:received?[{date,amount:received,at:date+'T08:00:00+08:00'}]:[]})
 }
 persist();$('financeStart').value=localDate(-6);$('financeEnd').value=TOMORROW;$('financeScope').value='demo';renderAll();if(!skipConfirm)toast('已加入 12 張明確標示的示範訂單');
}
$('demoData').onclick=()=>addDemo();
$('clearDemo').onclick=()=>{if(!state.orders.some(o=>o.demo)){toast('沒有示範訂單');return}if(confirm('移除所有標記為示範的訂單及其收款紀錄？不影響其他訂單或商品售價。')){state.orders=state.orders.filter(o=>!o.demo);persist();$('financeScope').value='all';renderAll();toast('已移除示範訂單')}};
$('exportFinance').onclick=()=>downloadCSV('財務彙整.csv',[['出貨日','客戶','預估應收','目前應收','累計實收','待收','繳費狀態','核價狀態','示範'],...financeOrders().map(o=>[o.delivery,o.customer,total(o.lines),due(o.lines),o.received,remaining(o),paymentLabel(o),unresolved(o)?'尚未結算':'已核對',o.demo?'是':'否']),[],['期間收款日','客戶','實收異動','示範'],...financeEvents().map(e=>[e.date,e.customer,e.amount,e.demo?'是':'否'])]);
$('exportOrders').onclick=()=>downloadCSV('訂單明細.csv',[['出貨日期','店家','聯絡方式','訂購來源','品項','訂購量','訂購單位','計價單位','預估量','預估單價','預估應收','實際計價量','實際單價','目前應收小計','繳費狀態','出貨','示範'],...filteredOrders().flatMap(o=>o.lines.map(r=>[o.delivery,o.customer,o.contact,o.source,r.name,r.qty,r.unit+(r.unitPending?'（待確認）':''),r.billUnit,r.billQty,r.price,estimated(r)??'',r.actualQty,r.actualPrice,dueLine(r)??'',paymentLabel(o),o.done?'已出貨':'待出貨',o.demo?'是':'否']))]);
$('exportSummary').onclick=()=>downloadCSV('備貨彙整.csv',[['出貨日期','品項','數量','單位','客戶明細'],...summaryData().map(r=>[$('summaryDate').value,r.name,r.qty,r.pending?'待確認':r.unit,r.details.join('；')])]);
// 行情獨立於店家售價；僅對公開政府 API 發送固定市場查詢，不傳任何訂單資料。
const marketSource='https://data.moa.gov.tw/Service/OpenData/FromM/FarmTransData.aspx?Market='+encodeURIComponent('屏東市')+'&top=1000';
let marketRows=[],marketError='',marketLoading=false;
function showMarket(){
 const body=marketLoading?'<p>正在取得最新交易資料…</p>':marketRows.length?'<p class="hint">最新交易日：'+enc(marketRows[0].date)+'。農業部公開批發均價，不等於店家售價；每台斤 = 0.6 公斤。</p>'+table(['作物','均價／公斤','換算／台斤'],marketRows.map(r=>[r.name,'NT$ '+format(r.avg),'NT$ '+format(money(r.avg*.6))])):'<div class="notice">'+enc(marketError||'暫未取得行情，請點選下方來源查詢。')+'</div>';
 openDetail('屏東果菜市場｜每日行情',body+'<div class="market-links"><a href="http://www.ptf.org.tw/pagepub/AppContent.aspx?GP=GP04.01" target="_blank" rel="noopener noreferrer">原指定行情站 ↗</a><a href="https://amis.afa.gov.tw/" target="_blank" rel="noopener noreferrer">農糧署交易行情 ↗</a><a href="https://data.moa.gov.tw/open_detail.aspx?id=037" target="_blank" rel="noopener noreferrer">農業部資料來源 ↗</a><button id="refreshMarket" class="secondary">重新整理</button></div>');
 $('refreshMarket').onclick=()=>loadMarket(true);
}
$('marketOpen').onclick=showMarket;
async function loadMarket(reopen=false){
 if(marketLoading)return;marketLoading=true;$('marketStatus').textContent='更新行情中…';if(reopen)showMarket();
 try{
  const resp=await fetch(marketSource,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!resp.ok)throw Error('來源回應失敗');const data=await resp.json();
  const rows=(Array.isArray(data)?data:data.Data||data.data||[]).map(x=>({date:String(x['交易日期']??x.TransDate??''),market:String(x['市場名稱']??x.MarketName??''),name:String(x['作物名稱']??x.CropName??''),avg:Number(x['平均價']??x.Avg_Price),volume:Number(x['交易量']??x.Trans_Quantity??0)})).filter(x=>x.market.includes('屏東')&&x.name&&x.date&&Number.isFinite(x.avg)&&x.avg>0);
  if(!rows.length)throw Error('今日未有可用交易資料');
  const date=[...new Set(rows.map(r=>r.date))].sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))[0];marketRows=rows.filter(r=>r.date===date).sort((a,b)=>b.volume-a.volume);marketError='';
  $('marketStatus').textContent=date+' 最新交易日 · 批發價';$('marketTicker').textContent=marketRows.slice(0,4).map(r=>r.name+' '+format(money(r.avg*.6))+'元/斤').join('　｜　');
 }catch{marketError='目前無法直接取得最新行情（可能休市或來源限制）。請開啟官方行情站查詢。';$('marketStatus').textContent=marketRows.length?'暫無新資料，顯示上次交易日':'即時行情暫無法取得';if(!marketRows.length)$('marketTicker').textContent='請查看行情明細與原站連結'}
 finally{marketLoading=false;if(reopen&&$('detailDialog').open)showMarket()}
}
function renderAll(){updateMetrics();renderOrders();renderSummary();markProcStale();renderPrices();renderQuick();renderCatalog();renderFinance()}
$('orderDate').value=TOMORROW;$('summaryDate').value=TOMORROW;$('delivery').value=TOMORROW;$('financeStart').value=localDate(-6);$('financeEnd').value=TOMORROW;
for(const id of ['orderDate','orderSearch','orderFilter'])$(id).addEventListener('input',renderOrders);
for(const id of ['summaryDate','summarySearch'])$(id).addEventListener('input',renderSummary);
for(const id of ['financeStart','financeEnd','financeScope'])$(id).addEventListener('input',renderFinance);
$('catalogSearch').addEventListener('input',renderCatalog);$('priceSearch').addEventListener('input',renderPrices);
populateDatalist();renderDraft();if(!state.demoInitialized&&(isNew||!state.orders.length)){state.demoInitialized=true;addDemo(true)}else{state.demoInitialized=true;persist();renderAll()}loadMarket();setInterval(()=>{if(!document.hidden)loadMarket()},30*60*1000);
