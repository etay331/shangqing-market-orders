'use strict';
const $=id=>document.getElementById(id);
const enc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localDate=(delta=0)=>{const d=new Date();d.setDate(d.getDate()+delta);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const TODAY=localDate(),TOMORROW=localDate(1),storeKey='market-order-book-v1';
const fresh=()=>({orders:[],prices:[]});
let state;try{state=JSON.parse(localStorage.getItem(storeKey))||fresh()}catch{state=fresh()}
if(!Array.isArray(state.orders)||!Array.isArray(state.prices))state=fresh();
let draft=[],editId=null;
const catalog=(window.CATALOG||[]).concat([{name:'蔥',category:'生鮮蔬菜',sub:'辛香料類'}]);
const format=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
const key=(name,unit)=>JSON.stringify([name.trim(),unit.trim()]);
const unitPrice=(name,unit)=>state.prices.find(p=>key(p.name,p.unit)===key(name,unit))?.value??'';
const hasPrice=r=>r.price!==''&&r.price!=null&&Number.isFinite(Number(r.price))&&Number(r.price)>=0;
const total=lines=>lines.reduce((s,r)=>s+(r.unit&&hasPrice(r)?Number(r.qty||0)*Number(r.price):0),0);
const persist=()=>{try{localStorage.setItem(storeKey,JSON.stringify(state));return true}catch{toast('裝置無法儲存資料；請檢查瀏覽器設定。');return false}};
function toast(t){$('toast').textContent=t;$('toast').classList.remove('hidden');setTimeout(()=>$('toast').classList.add('hidden'),3000)}
function notice(id,t){$(id).textContent=t;$(id).classList.toggle('hidden',!t)}
const blank=()=>({name:'',qty:'',unit:'',price:'',original:'',unparsed:false});
function parseOrder(text){
 const lines=text.normalize('NFKC').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 let customer='',rows=[];
 if(lines.length&&!/\d/.test(lines[0]))customer=lines.shift().replace(/^(客戶|店家)\s*[:：]?\s*/,'');
 for(const line of lines){
  const m=line.match(/^(.+?)\s*[:：xX×]?\s*(\d+(?:\.\d+)?)(?:\s*)([^\d\s].*)?$/);
  if(!m){rows.push({...blank(),name:line,original:line,unparsed:true});continue}
  let name=m[1].trim().replace(/[：:xX×\s]+$/,''); let unit=(m[3]||'').trim();
  rows.push({name,qty:m[2],unit,price:unitPrice(name,unit),original:line,unparsed:false});
 }
 return {customer,rows};
}
function updateMetrics(){
 $('todayCount').textContent=state.orders.filter(o=>o.entryDate===TODAY).length;
 $('tomorrowCount').textContent=state.orders.filter(o=>o.delivery===TOMORROW&&!o.done).length;
 $('pendingCount').textContent=state.orders.flatMap(o=>o.lines).filter(r=>!r.unit).length;
}
function updateTotal(){$('lineCount').textContent=draft.length+' 筆';$('draftTotal').textContent='NT$ '+format(total(draft))}
function renderDraft(){
 $('draftRows').innerHTML=draft.length?draft.map((r,i)=>'<div class="draft-row" data-row="'+i+'"><label>品項<input list="products" data-field="name" value="'+enc(r.name)+'" placeholder="品項"></label><label>數量<input data-field="qty" type="number" min="0.01" step="any" value="'+enc(r.qty)+'" placeholder="數量"></label><label>單位<input data-field="unit" class="'+(!r.unit?'warn-input':'')+'" list="units" value="'+enc(r.unit)+'" placeholder="待確認"></label><label>單價（元）<input data-field="price" type="number" min="0" step=".01" value="'+enc(r.price)+'" placeholder="未設定"></label><button class="remove" data-remove="'+i+'" aria-label="刪除第'+(i+1)+'項">×</button><p class="line-warning '+(r.unit&&!r.unparsed?'hidden':'')+'">'+(r.unparsed?'無法辨識，請核對原文：'+enc(r.original):'未提供單位，請人工確認')+'</p></div>').join(''):'<div class="empty">目前沒有品項，貼上訊息或手動新增。</div>';
 updateTotal();
}
$('draftRows').addEventListener('input',e=>{
 const row=e.target.closest('[data-row]'),field=e.target.dataset.field;if(!row||!field)return;
 const r=draft[Number(row.dataset.row)],v=e.target.value;
 r[field]=v;
 if(field==='name'||field==='unit'){const p=unitPrice(r.name,r.unit);r.price=p;row.querySelector('[data-field=price]').value=p}
 if(field==='qty'&&Number(v)>0)r.unparsed=false;
 const warn=row.querySelector('.line-warning');warn.textContent=r.unparsed?'無法辨識，請核對原文：'+r.original:'未提供單位，請人工確認';warn.classList.toggle('hidden',!!r.unit&&!r.unparsed);
 row.querySelector('[data-field=unit]').classList.toggle('warn-input',!r.unit);updateTotal();
});
$('draftRows').addEventListener('click',e=>{if(e.target.dataset.remove!==undefined){draft.splice(Number(e.target.dataset.remove),1);renderDraft()}});
const addRow=()=>{draft.push(blank());renderDraft();$('draftRows').lastElementChild?.querySelector('input')?.focus()};
$('manual').onclick=addRow;$('addRow').onclick=addRow;
function clearDraft(){draft=[];editId=null;$('customer').value='';$('message').value='';$('delivery').value=TOMORROW;$('source').value='訊息';$('save').textContent='儲存訂單';notice('saveNote','');notice('parseNote','');renderDraft()}
$('clear').onclick=()=>{if(!draft.length||confirm('清空目前草稿？'))clearDraft()};
$('sample').onclick=()=>{if(draft.length&&!confirm('帶入範例並取代目前草稿？'))return;clearDraft();$('message').value='範例店家 A\n蔥 5斤\n白蘿蔔 2斤\n香菜 3斤\n油麵 5\n陽春麵 5\n菠菜 5斤';$('parse').click()};
$('parse').onclick=()=>{
 if(! $('message').value.trim()){notice('parseNote','請先貼上訊息。');return}
 if(draft.length&&!confirm('重新辨識會取代目前品項，確定繼續？'))return;
 const p=parseOrder($('message').value);if(p.customer)$('customer').value=p.customer;
 draft=p.rows;renderDraft();const missing=draft.filter(x=>!x.unit||x.unparsed).length;
 notice('parseNote','已辨識 '+draft.length+' 筆品項。'+(missing?' '+missing+' 筆缺單位或需人工確認。':'請核對內容後儲存。'));
};
const viewInfo={entry:['新增訂單','貼上訊息或手動登錄電話訂單，確認再儲存。'],orders:['訂單紀錄','依出貨日與客戶查看每張訂單。'],summary:['每日備貨','整合各客戶品項，清楚知道需要備多少貨。'],prices:['售價設定','設定實際售價及常用商品。']};
function switchView(v){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('hidden',x.id!==v));document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.view===v));$('heading').textContent=viewInfo[v][0];$('subtitle').textContent=viewInfo[v][1];$('sample').classList.toggle('hidden',v!=='entry');renderAll();window.scrollTo(0,0)}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
$('save').onclick=()=>{
 const customer=$('customer').value.trim(),delivery=$('delivery').value;
 if(!customer||!delivery||!draft.length){notice('saveNote','請填寫客戶名稱、出貨日期並至少新增一個品項。');return}
 const lines=draft.map(r=>({...r,name:r.name.trim(),unit:r.unit.trim()}));
 if(lines.some(r=>!r.name||!Number.isFinite(Number(r.qty))||Number(r.qty)<=0||r.unparsed||(!hasPrice(r)&&r.price!==''))){notice('saveNote','請確認每筆品項、數量與售價，數量須大於零。');return}
 if(!editId&&state.orders.some(o=>o.customer===customer&&o.delivery===delivery)&&!confirm('同一店家同一天已有訂單。確定這是另加的訂單，而非更正或重複訊息？')){notice('saveNote','若為更正，請到訂單紀錄編輯原訂單。');return}
 const old=state.orders.find(o=>o.id===editId);
 const order={id:editId||Date.now().toString(36)+Math.random().toString(36).slice(2),customer,delivery,source:$('source').value,entryDate:old?.entryDate||TODAY,original:$('message').value,lines:lines.map(r=>({...r,qty:Number(r.qty),price:hasPrice(r)?Number(r.price):''})),done:old?.done||false};
 if(editId)state.orders=state.orders.map(o=>o.id===editId?order:o);else state.orders.push(order);
 if(!persist())return;clearDraft();$('orderDate').value=delivery;$('summaryDate').value=delivery;switchView('orders');toast(lines.some(r=>!r.unit)?'已儲存，未確認單位已標示':'訂單已儲存');
};
function filteredOrders(){let d=$('orderDate').value,q=$('orderSearch').value.trim().toLowerCase();return state.orders.filter(o=>(!d||o.delivery===d)&&(!q||[o.customer,...o.lines.map(r=>r.name)].some(s=>s.toLowerCase().includes(q))))}
function renderOrders(){const orders=filteredOrders();$('orderList').innerHTML=orders.length?orders.map(o=>{
 const pending=o.lines.filter(r=>!r.unit).length,missing=o.lines.filter(r=>!hasPrice(r)).length;
 return '<article class="order-card"><div class="order-top"><h3>'+enc(o.customer)+'</h3><span class="chip '+(pending?'warn':'')+'">'+(o.done?'已出貨':pending?'待確認 '+pending+' 筆':'待備貨')+'</span></div><div class="order-meta">出貨 '+enc(o.delivery)+' · '+enc(o.source)+' · '+o.lines.length+' 個品項</div><div class="order-detail">'+o.lines.map(r=>enc(r.name)+'　'+format(r.qty)+' '+enc(r.unit||'（單位待確認）')+(hasPrice(r)&&r.unit?' · NT$ '+format(r.qty*r.price):'')).join('<br>')+'</div><p>已確認金額：NT$ '+format(total(o.lines))+(missing?'（部分未計價）':'')+'</p><div class="order-btns"><button class="secondary" data-edit="'+enc(o.id)+'">編輯／更正</button><button class="secondary" data-done="'+enc(o.id)+'">'+(o.done?'標為待出貨':'標為已出貨')+'</button><button class="secondary" data-delete="'+enc(o.id)+'">刪除</button></div></article>'
 }).join(''):'<div class="empty">這天還沒有符合條件的訂單。</div>'}
$('orderList').onclick=e=>{const b=e.target.closest('button');if(!b)return;const id=b.dataset.edit||b.dataset.done||b.dataset.delete;const o=state.orders.find(x=>x.id===id);if(!o)return;
 if(b.dataset.edit){if(draft.length&&!confirm('取代尚未儲存的草稿？'))return;editId=o.id;draft=o.lines.map(r=>({...r}));$('customer').value=o.customer;$('delivery').value=o.delivery;$('source').value=o.source;$('message').value=o.original||'';$('save').textContent='更新原訂單';notice('parseNote','正在編輯已儲存訂單，不會另外新增。');renderDraft();switchView('entry');}
 else if(b.dataset.done){if(!o.done&&o.lines.some(r=>!r.unit)){toast('請先確認所有品項單位。');return}o.done=!o.done;persist();renderAll()}
 else if(b.dataset.delete&&confirm('確定刪除這張訂單？')){state.orders=state.orders.filter(x=>x.id!==id);persist();renderAll();}
};
function summarize(orders,q=''){
 const map=new Map();
 for(const o of orders)for(const [index,r] of o.lines.entries()){if(q&&!r.name.toLowerCase().includes(q.toLowerCase()))continue;
 const k=r.unit?key(r.name,r.unit):JSON.stringify([o.id,index]);if(!map.has(k))map.set(k,{name:r.name,unit:r.unit,qty:0,customers:new Set(),pending:!r.unit,details:[]});
 const item=map.get(k);item.qty+=Number(r.qty);item.customers.add(o.customer);item.details.push(o.customer+' '+format(r.qty));}
 return [...map.values()].sort((a,b)=>Number(a.pending)-Number(b.pending)||a.name.localeCompare(b.name,'zh-Hant'));
}
function summaryData(){return summarize(state.orders.filter(o=>!$('summaryDate').value||o.delivery===$('summaryDate').value),$('summarySearch').value.trim())}
function renderSummary(){const rows=summaryData();$('summaryList').innerHTML=rows.length?'<div class="line-list"><table><thead><tr><th>品項</th><th>總數量</th><th>客戶明細</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+enc(r.name)+'</td><td><strong>'+format(r.qty)+'</strong> '+enc(r.unit||'')+(r.pending?' <span class="chip warn">待確認單位</span>':'')+'</td><td>'+r.details.map(enc).join('<br>')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">此出貨日尚無符合條件的訂單。</div>'}
// 常改售價清單以品項 + 計價單位為識別，獨立於訂單與正式售價。
const leafyNames=[...new Set(catalog.filter(p=>p.sub==='葉菜類').map(p=>p.name))];
const initialQuickPins=()=>leafyNames.flatMap(name=>{
 const existing=state.prices.filter(p=>p.name===name);
 return existing.length?existing.map(p=>({name,unit:p.unit})):[{name,unit:'斤'}];
});
if(!Array.isArray(state.quickPins))state.quickPins=initialQuickPins();
const quickDraft=new Map();
function quickKey(p){return key(p.name,p.unit)}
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
 const name=$('quickName').value.trim(),unit=$('quickUnit').value.trim();
 if(!name||!unit){notice('quickNote','請填寫品項與計價單位。');return}
 if(state.quickPins.some(p=>quickKey(p)===key(name,unit))){notice('quickNote','此品項與單位已在常改清單中。');return}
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
 const before=state.prices.map(p=>({...p}));
 for(const p of changes){
  const old=state.prices.find(x=>key(x.name,x.unit)===key(p.name,p.unit));
  if(old)old.value=Number(p.value);else state.prices.push({name:p.name,unit:p.unit,value:Number(p.value)});
 }
 if(!persist()){state.prices=before;return}
 quickDraft.clear();renderQuick();renderPrices();populateDatalist();
 notice('quickNote','已更新 '+changes.length+' 項售價。既有訂單成交單價不變。');
};
function renderPrices(){$('priceList').innerHTML=state.prices.length?'<div class="line-list"><table><thead><tr><th>品項</th><th>單位</th><th>售價</th><th>操作</th></tr></thead><tbody>'+state.prices.map((p,i)=>'<tr><td>'+enc(p.name)+'</td><td>'+enc(p.unit)+'</td><td>NT$ '+format(p.value)+'</td><td><button class="secondary" data-price="'+i+'">編輯</button></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">尚未設定售價，請輸入實際售價。</div>'}
$('savePrice').onclick=()=>{const name=$('priceName').value.trim(),unit=$('priceUnit').value.trim(),value=$('priceValue').value;
 if(!name||!unit||value===''||!Number.isFinite(Number(value))||Number(value)<0){notice('priceNote','請輸入品項、單位和非負售價。');return}
 const old=state.prices.find(p=>key(p.name,p.unit)===key(name,unit));if(old)old.value=Number(value);else state.prices.push({name,unit,value:Number(value)});
 if(persist()){notice('priceNote','已儲存；舊訂單成交單價不變。');renderPrices();renderQuick();populateDatalist()}
};
$('priceList').onclick=e=>{if(e.target.dataset.price!==undefined){const p=state.prices[Number(e.target.dataset.price)];$('priceName').value=p.name;$('priceUnit').value=p.unit;$('priceValue').value=p.value;$('priceValue').focus()}};
function renderCatalog(){const q=$('catalogSearch').value.trim().toLowerCase();let rows=catalog.filter(r=>[r.name,r.category,r.sub].some(s=>s.toLowerCase().includes(q)));$('catalogCount').textContent=rows.length+' 項';$('catalogList').innerHTML=rows.map(r=>'<button class="catalog-product" data-product="'+enc(r.name)+'">'+enc(r.name)+'<small>'+enc(r.category)+' · '+enc(r.sub)+'</small></button>').join('')||'<p>沒有符合的品項，可以手動輸入新名稱。</p>'}
$('catalogList').onclick=e=>{const b=e.target.closest('[data-product]');if(!b)return;$('priceName').value=b.dataset.product;$('priceUnit').focus();window.scrollTo({top:0,behavior:'smooth'})};
function populateDatalist(){$('products').innerHTML=[...new Set(catalog.map(r=>r.name).concat(state.prices.map(p=>p.name),state.quickPins.map(p=>p.name)))].map(n=>'<option value="'+enc(n)+'">').join('')}
function downloadCSV(name,rows){
 const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('exportOrders').onclick=()=>downloadCSV('訂單明細.csv',[['出貨日期','店家','訂購來源','品項','數量','單位','成交單價','小計','狀態'],...filteredOrders().flatMap(o=>o.lines.map(r=>[o.delivery,o.customer,o.source,r.name,r.qty,r.unit||'待確認',r.price,r.unit&&hasPrice(r)?r.qty*r.price:'',o.done?'已出貨':'待出貨']))]);
$('exportSummary').onclick=()=>downloadCSV('備貨彙整.csv',[['出貨日期','品項','數量','單位','客戶明細'],...summaryData().map(r=>[$('summaryDate').value,r.name,r.qty,r.unit||'待確認',r.details.join('；')])]);
function renderAll(){updateMetrics();renderOrders();renderSummary();renderPrices();renderQuick();renderCatalog()}
$('orderDate').value=TOMORROW;$('summaryDate').value=TOMORROW;$('delivery').value=TOMORROW;
for(const id of ['orderDate','orderSearch'])$(id).addEventListener('input',renderOrders);
for(const id of ['summaryDate','summarySearch'])$(id).addEventListener('input',renderSummary);
$('catalogSearch').addEventListener('input',renderCatalog);
populateDatalist();renderDraft();renderAll();
