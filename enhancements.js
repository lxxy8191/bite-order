/* BITE经营增强模块：库存、日利润、月报与iPad视觉优化 */
(function(){
  if (!window.localStorage) return;
  if (!db.inventory) db.inventory = {};
  db.products.forEach(p => { if (!db.inventory[p.id]) db.inventory[p.id] = {tracked:false, stock:0}; });
  save();

  const tabs = document.getElementById('adminTabs');
  const reports = document.getElementById('tab-reports');
  const inventoryTab = document.createElement('button');
  inventoryTab.className = 'tab'; inventoryTab.dataset.tab = 'inventory'; inventoryTab.textContent = '库存管理';
  tabs.insertBefore(inventoryTab, tabs.querySelector('[data-tab="expenses"]'));
  const monthlyTab = document.createElement('button');
  monthlyTab.className = 'tab'; monthlyTab.dataset.tab = 'monthly'; monthlyTab.textContent = '月度报表';
  tabs.appendChild(monthlyTab);

  const invPanel = document.createElement('div');
  invPanel.id = 'tab-inventory'; invPanel.className = 'hidden';
  invPanel.innerHTML = '<div class="section-title"><h2>库存管理</h2><span class="muted">开启库存跟踪后，顾客下单自动扣减</span></div><div class="panel"><p class="hint">未开启跟踪的商品不限制销售。建议先录入实际库存，再开启跟踪。库存为0时将阻止该商品继续下单。</p><div class="tablewrap"><table><thead><tr><th>商品</th><th>库存跟踪</th><th>当前库存</th><th>操作</th></tr></thead><tbody id="inventoryRows"></tbody></table></div></div><div class="panel"><h3>库存变动记录</h3><div id="inventoryLog" class="hint">开启库存跟踪后可查看最近的入库与销售扣减。</div></div>';
  reports.parentNode.insertBefore(invPanel, reports.nextSibling);
  const monthPanel = document.createElement('div');
  monthPanel.id = 'tab-monthly'; monthPanel.className = 'hidden';
  monthPanel.innerHTML = '<div class="section-title"><h2>月度经营报表</h2><span class="muted">按已收款订单统计</span></div><div class="row"><div class="field"><label>选择月份</label><input id="monthPick" type="month"></div><button class="btn" id="monthRefresh">生成报表</button></div><div id="monthContent"></div>';
  invPanel.parentNode.insertBefore(monthPanel, invPanel.nextSibling);

  const baseAdminTab = adminTab;
  adminTab = function(t){
    tabNow=t;
    document.querySelectorAll('#adminTabs .tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));
    ['orders','productsAdmin','expenses','reports','settings','inventory','monthly'].forEach(x=>{
      const el=document.getElementById('tab-'+x); if(el) el.classList.toggle('hidden',x!==t);
    });
    if(t==='inventory') renderInventory();
    if(t==='monthly') renderMonthly();
    if(t==='reports') { renderReport(); renderDailyProfit(); }
    if(['orders','productsAdmin','expenses','settings'].includes(t)) renderAdmin();
  };

  function inv(p){db.inventory=db.inventory||{};return db.inventory[p.id]||(db.inventory[p.id]={tracked:false,stock:0});}
  function renderInventory(){
    document.getElementById('inventoryRows').innerHTML=db.products.map(p=>{
      const v=inv(p);
      return '<tr><td><b>'+esc(p.name)+'</b><div class="muted">'+esc(p.cat)+'</div></td><td><label class="switchline"><input type="checkbox" data-track="'+p.id+'" '+(v.tracked?'checked':'')+'> 跟踪库存</label></td><td><b>'+ (v.tracked?Number(v.stock):'未启用') +'</b></td><td><button class="btn" data-stock="'+p.id+'">入库 / 盘点</button></td></tr>';
    }).join('');
    document.querySelectorAll('[data-track]').forEach(el=>el.onchange=()=>{
      const p=db.products.find(x=>x.id==el.dataset.track),v=inv(p);
      if(el.checked && !(v.stock>0)){const n=prompt('首次启用库存，请输入当前实际库存数量', '0');if(n===null){el.checked=false;return;}if(!Number.isInteger(Number(n))||Number(n)<0){toast('请输入大于或等于0的整数');el.checked=false;return;}v.stock=Number(n);}
      v.tracked=el.checked;save();renderInventory();
    });
    document.querySelectorAll('[data-stock]').forEach(el=>el.onclick=()=>{
      const p=db.products.find(x=>x.id==el.dataset.stock),v=inv(p);
      const n=prompt('请输入盘点后的实际库存数量',String(v.stock||0));if(n===null)return;
      if(!Number.isInteger(Number(n))||Number(n)<0)return toast('请输入大于或等于0的整数');
      const old=Number(v.stock||0);v.stock=Number(n);v.tracked=true;
      addInvLog(p.name,'盘点调整',v.stock-old,v.stock);save();renderInventory();
    });
    const logs=(db.inventoryLogs||[]).slice(-12).reverse();
    document.getElementById('inventoryLog').innerHTML=logs.length?logs.map(x=>'<div class="cartrow"><span>'+esc(x.name)+' · '+esc(x.type)+' <small class="muted">'+esc(x.time)+'</small></span><b>'+(x.change>0?'+':'')+x.change+'，余 '+x.stock+'</b></div>').join(''):'暂无库存变动记录';
  }
  function addInvLog(name,type,change,stock){
    db.inventoryLogs=db.inventoryLogs||[];
    db.inventoryLogs.push({name,type,change,stock,time:new Date().toLocaleString()});
  }

  /* 覆盖顾客下单：先检查库存，成功后扣减 */
  document.getElementById('checkoutBtn').onclick=function(){
    const items=Object.entries(cart).map(([id,q])=>{const p=db.products.find(x=>x.id==id);return p?{p,q}:null;}).filter(Boolean);
    if(!items.length)return;
    for(const x of items){const v=inv(x.p);if(v.tracked&&v.stock<x.q){toast(x.p.name+' 库存不足，剩余 '+v.stock+' 份');return;}}
    const snapshot=items.map(x=>({id:x.p.id,name:x.p.name,price:x.p.price,cost:x.p.cost,qty:x.q}));
    const total=snapshot.reduce((s,x)=>s+x.price*x.qty,0);
    db.orders.unshift({id:Date.now(),time:new Date().toISOString(),items:snapshot,total,status:'待制作',payment:'未收款',paid:false});
    items.forEach(x=>{const v=inv(x.p);if(v.tracked){v.stock-=x.q;addInvLog(x.p.name,'销售扣减',-x.q,v.stock);}});
    save();cart={};renderCart();toast('下单成功，请到收银台付款');
  };

  /* 每日利润：已收款销售额 - 已售商品成本 - 当日登记支出 */
  const oldRenderReport=renderReport;
  renderReport=function(){oldRenderReport();renderDailyProfit();};
  function dateKey(d){return new Date(d).toLocaleDateString('en-CA');}
  function profitFor(from,to){
    const os=db.orders.filter(o=>o.paid&&dateKey(o.time)>=from&&dateKey(o.time)<=to&&o.status!=='已取消');
    const revenue=os.reduce((s,o)=>s+Number(o.total||0),0);
    let cost=0,known=true;
    os.forEach(o=>(o.items||[]).forEach(i=>{if(i.cost==null)known=false;else cost+=Number(i.cost)*Number(i.qty||0);}));
    const expenses=db.expenses.filter(e=>e.date>=from&&e.date<=to).reduce((s,e)=>s+Number(e.amount||0),0);
    return {orders:os.length,revenue,cost,expenses,profit:known?revenue-cost-expenses:null,known};
  }
  function renderDailyProfit(){
    const from=document.getElementById('reportFrom').value,to=document.getElementById('reportTo').value;
    if(!from||!to)return;
    const d=profitFor(from,to);
    const html='<div class="panel"><h3>利润估算</h3><div class="stats"><div class="stat"><span class="muted">已收款营业额</span><strong>'+money(d.revenue)+'</strong></div><div class="stat"><span class="muted">商品成本</span><strong>'+(d.known?money(d.cost):'待补成本')+'</strong></div><div class="stat"><span class="muted">登记支出</span><strong>'+money(d.expenses)+'</strong></div></div><p class="profitline">估算净结余：<b>'+(d.known?money(d.profit):'成本资料不完整')+'</b></p><p class="hint">仅统计已收款且未取消订单。未登记的租金、水电、人工、平台费用等不会自动计入。</p></div>';
    const node=document.getElementById('reportContent');node.insertAdjacentHTML('afterbegin',html);
  }
  function renderMonthly(){
    const pick=document.getElementById('monthPick');
    if(!pick.value)pick.value=new Date().toISOString().slice(0,7);
    const [y,m]=pick.value.split('-').map(Number);
    if(!y||!m)return;
    const from=pick.value+'-01',to=pick.value+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0');
    const d=profitFor(from,to);
    const days={};for(let n=1;n<=new Date(y,m,0).getDate();n++){const key=pick.value+'-'+String(n).padStart(2,'0');days[key]={revenue:0,orders:0};}
    const hot={};
    db.orders.filter(o=>o.paid&&o.status!=='已取消'&&dateKey(o.time)>=from&&dateKey(o.time)<=to).forEach(o=>{
      const key=dateKey(o.time);days[key].revenue+=Number(o.total||0);days[key].orders++;
      (o.items||[]).forEach(i=>hot[i.name]=(hot[i.name]||0)+Number(i.qty||0));
    });
    const rows=Object.entries(days).filter(([,v])=>v.orders||v.revenue).map(([k,v])=>'<tr><td>'+k+'</td><td>'+v.orders+'</td><td>'+money(v.revenue)+'</td></tr>').join('');
    const top=Object.entries(hot).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([n,q])=>'<div class="cartrow"><span>'+esc(n)+'</span><b>'+q+' 份</b></div>').join('');
    document.getElementById('monthContent').innerHTML='<div class="stats"><div class="stat"><span class="muted">本月订单</span><strong>'+d.orders+'</strong></div><div class="stat"><span class="muted">本月营业额</span><strong>'+money(d.revenue)+'</strong></div><div class="stat"><span class="muted">商品成本</span><strong>'+(d.known?money(d.cost):'待补成本')+'</strong></div><div class="stat"><span class="muted">登记支出</span><strong>'+money(d.expenses)+'</strong></div><div class="stat"><span class="muted">估算净结余</span><strong>'+(d.known?money(d.profit):'待补成本')+'</strong></div></div><div class="panel"><h3>每日营业额</h3><div class="tablewrap"><table><thead><tr><th>日期</th><th>订单数</th><th>营业额</th></tr></thead><tbody>'+(rows||'<tr><td colspan="3">本月暂无已收款订单</td></tr>')+'</tbody></table></div></div><div class="panel"><h3>热销商品 TOP 8</h3>'+(top||'<p class="hint">暂无销售数据</p>')+'</div>';
  }
  document.getElementById('monthRefresh').onclick=renderMonthly;
  document.getElementById('monthPick').onchange=renderMonthly;
  const originalShop=renderShop;
  renderShop=function(){originalShop();document.querySelectorAll('.product').forEach(card=>card.classList.add('bite-product-card'));};
  const oldAdmin=renderAdmin;
  renderAdmin=function(){oldAdmin();if(tabNow==='inventory')renderInventory();if(tabNow==='monthly')renderMonthly();};
  document.getElementById('adminTabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b&&(b.dataset.tab==='inventory'||b.dataset.tab==='monthly'))adminTab(b.dataset.tab);});
  renderShop();
})();