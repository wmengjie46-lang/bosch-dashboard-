/* ---------------------------------------------------------
   Data Loading & Processing
--------------------------------------------------------- */
let records = [];
let countryEntities = {};
let countryOrder = [];
const countryName = {AU:'Australia',CN:'China',ID:'Indonesia',JP:'Japan',KR:'Korea',MY:'Malaysia',NZ:'New Zealand',PH:'Philippines',SG:'Singapore',TH:'Thailand',TW:'Taiwan'};
let currencyByCountry = {};
let logAreas = [];
const states = ['HG1','HG2','HG3','HG4','HG5'];
const lightColor = {Green:'#009D5F', Yellow:'#F2A93B', Red:'#D8101D'};
const lightRank = {Green:0, Yellow:1, Red:2};
let ANNUAL_TARGET = 0;

fetch('data/data.csv')
  .then(res => res.text())
  .then(csvText => {
    const startIndex = csvText.indexOf('Measure no.,Measure title');
    const cleanCsv = csvText.substring(startIndex);
    
    Papa.parse(cleanCsv, {
      header: true,
      skipEmptyLines: true,
      complete: function(results) {
        processData(results.data);
      }
    });
  })
  .catch(err => console.error('Failed to load data.csv', err));

function processData(data) {
  records = [];
  const areaSet = new Set();
  
  data.forEach(row => {
    if (!row['Entity/plant']) return;
    
    // Find the savings column for 2026 TEUR dynamically since headers have newlines
    let savings2026Key = Object.keys(row).find(k => k && k.includes('savings') && k.includes('2026') && k.includes('[TEUR]'));
    let savingsVal = parseFloat(row[savings2026Key]);
    if (isNaN(savingsVal)) savingsVal = 0;
    
    let actualState = row['Actual state'] || row['Hardness grade'] || 'HG1';
    actualState = actualState.replace(/\s+/g, '');
    if (actualState.match(/^H\d$/)) actualState = actualState.replace('H', 'HG');
    if (!states.includes(actualState)) actualState = 'HG1';
    
    let targetState = row['Target state'] || actualState;
    targetState = targetState.replace(/\s+/g, '');
    if (targetState.match(/^H\d$/)) targetState = targetState.replace('H', 'HG');
    if (!states.includes(targetState)) targetState = 'HG1';
    
    const country = row['Country'] || 'Unknown';
    const entity = row['Entity/plant'];
    const currency = row['Local currency'] || 'Unknown';
    const logArea = row['LOG Area'] || 'Unknown';
    
    records.push({
      entity: entity,
      country: country,
      currency: currency,
      responsible: row['Measure responsible'] || '—',
      contact: row['GB/plant validation contact person'] || '—',
      section: row['Section'] || '—',
      logArea: logArea,
      category: row['Measure category'] || '—',
      actualState: actualState,
      targetState: targetState,
      status: (row['Measure status'] || 'Open/ongoing').trim(),
      trafficLight: (row['Traffic light'] || 'Green').trim(),
      savings: savingsVal
    });
    
    if (!countryEntities[country]) countryEntities[country] = new Set();
    countryEntities[country].add(entity);
    currencyByCountry[country] = currency;
    areaSet.add(logArea);
    
    if (!countryName[country]) countryName[country] = country;
  });
  
  Object.keys(countryEntities).forEach(c => {
    countryEntities[c] = Array.from(countryEntities[c]).sort();
  });
  countryOrder = Object.keys(countryEntities).sort();
  logAreas = Array.from(areaSet).sort();
  
  ANNUAL_TARGET = Math.round(records.reduce((a,r) => a + r.savings, 0) * 1.33);
  
  initDashboard();
}

/* ---------------------------------------------------------
   Filter + drill state
--------------------------------------------------------- */
const state = { country:'ALL', entity:'ALL', area:'ALL', status:'ALL' };

function populateSelect(sel, values, formatter){
  const firstChild = sel.firstElementChild;
  sel.innerHTML = '';
  if(firstChild) sel.appendChild(firstChild);
  
  values.forEach(v => {
    const opt = document.createElement('option');
    opt.value = v; opt.textContent = formatter ? formatter(v) : v;
    sel.appendChild(opt);
  });
}

const countryFilter = document.getElementById('countryFilter');
const entityFilter = document.getElementById('entityFilter');
const areaFilter = document.getElementById('areaFilter');
const statusFilterEl = document.getElementById('statusFilter');

function initDashboard() {
  const dateOptions = { month: 'short', day: '2-digit', year: 'numeric' };
  const formattedDate = new Date().toLocaleDateString('en-US', dateOptions);
  document.getElementById('updateDateText').textContent = `Live data · updated ${formattedDate}`;

  populateSelect(countryFilter, countryOrder, c => countryName[c] + ' (' + c + ')');
  populateSelect(areaFilter, logAreas);
  
  refreshEntityOptions();
  render();
}

function refreshEntityOptions(){
  entityFilter.innerHTML = '<option value="ALL">All Entities / Plants</option>';
  if (state.country === 'ALL'){
    entityFilter.disabled = true;
    state.entity = 'ALL';
  } else {
    entityFilter.disabled = false;
    populateSelect(entityFilter, countryEntities[state.country]);
    entityFilter.value = state.entity;
  }
}

countryFilter.addEventListener('change', e => { state.country = e.target.value; state.entity = 'ALL'; refreshEntityOptions(); render(); });
entityFilter.addEventListener('change', e => { state.entity = e.target.value; render(); });
areaFilter.addEventListener('change', e => { state.area = e.target.value; render(); });
statusFilterEl.addEventListener('change', e => { state.status = e.target.value; render(); });
document.getElementById('resetFilters').addEventListener('click', () => {
  state.country='ALL'; state.entity='ALL'; state.area='ALL'; state.status='ALL';
  countryFilter.value='ALL'; areaFilter.value='ALL'; statusFilterEl.value='ALL';
  refreshEntityOptions();
  render();
});
document.getElementById('drillBack').addEventListener('click', () => {
  if (state.entity !== 'ALL'){ state.entity = 'ALL'; entityFilter.value = 'ALL'; }
  else if (state.country !== 'ALL'){ state.country = 'ALL'; countryFilter.value = 'ALL'; refreshEntityOptions(); }
  render();
});

function getFiltered(){
  return records.filter(r => {
    if (state.country !== 'ALL' && r.country !== state.country) return false;
    if (state.entity !== 'ALL' && r.entity !== state.entity) return false;
    if (state.area !== 'ALL' && r.logArea !== state.area) return false;
    if (state.status !== 'ALL' && r.status !== state.status) return false;
    return true;
  });
}

/* ---------------------------------------------------------
   KPI count-up + target progress
--------------------------------------------------------- */
function animateCount(el, to, duration=900){
  const start = performance.now();
  function tick(now){
    const p = Math.min(1, (now-start)/duration);
    const eased = 1 - Math.pow(1-p, 3);
    el.textContent = (to*eased).toLocaleString('en-US', {maximumFractionDigits:1, minimumFractionDigits:1});
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// target bar removed per user request

/* ---------------------------------------------------------
   Summary tiles
--------------------------------------------------------- */
function renderSummaryCards(filtered){
  const counts = {Red:0, Yellow:0, Green:0};
  filtered.forEach(r => {
    if(counts[r.trafficLight] !== undefined) counts[r.trafficLight]++;
  });
  document.getElementById('healthRed').textContent = counts.Red;
  document.getElementById('healthYellow').textContent = counts.Yellow;
  document.getElementById('healthGreen').textContent = counts.Green;

  const open = filtered.filter(r => r.status.toLowerCase().includes('open')).length;
  const closed = filtered.filter(r => r.status.toLowerCase().includes('closed')).length;
  document.getElementById('statusOpen').textContent = open;
  document.getElementById('statusClosed').textContent = closed;

  document.getElementById('activeEntities').textContent = new Set(filtered.map(r=>r.entity)).size;

  const catCounts = {};
  filtered.forEach(r => catCounts[r.category] = (catCounts[r.category]||0) + 1);
  let topCat = '—', topN = 0;
  Object.entries(catCounts).forEach(([c,n]) => { if (n > topN){ topN = n; topCat = c; } });
  document.getElementById('topCategory').textContent = filtered.length ? topCat : '—';
}

/* ---------------------------------------------------------
   Chart: Country -> Entity/Plant -> Measure Responsible
--------------------------------------------------------- */
let chart;
const dotPlugin = {
  id: 'dotPlugin',
  afterDatasetsDraw(c){
    const {ctx} = c;
    const meta = c.getDatasetMeta(0);
    meta.data.forEach((bar, i) => {
      const d = c._barMeta[i];
      if (!d || !lightColor[d.trafficLight]) return;
      const {x, y} = bar.getProps(['x','y'], true);
      const color = lightColor[d.trafficLight];
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y - 10, 4.5, 0, Math.PI*2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y - 10, 4.5, 0, Math.PI*2);
      ctx.stroke();
      ctx.restore();
    });
  }
};

function worstStatus(list){
  return list.reduce((worst, r) => lightRank[r.trafficLight] > lightRank[worst] ? r.trafficLight : worst, 'Green');
}

function buildChart(filtered){
  const canvas = document.getElementById('savingsChart');
  const inner = document.getElementById('chartInner');
  const chartScroll = document.getElementById('chartScroll');
  const drillBack = document.getElementById('drillBack');
  const drillBackLabel = document.getElementById('drillBackLabel');
  const chartTitle = document.getElementById('chartTitle');
  const chartSubtitle = document.getElementById('chartSubtitle');

  let labels, dataValues, barMeta, clickHandler, level;

  if (state.country === 'ALL'){
    level = 'country';
    drillBack.classList.add('hidden');
    chartTitle.textContent = 'Savings by Country';
    chartSubtitle.textContent = 'Click a bar to drill into entities / plants · dot glow = rollup status';
    const grouped = {};
    countryOrder.forEach(c => grouped[c] = []);
    filtered.forEach(r => { if(grouped[r.country]) grouped[r.country].push(r); });
    const active = countryOrder.filter(c => grouped[c] && grouped[c].length);
    labels = active.map(c => c);
    dataValues = active.map(c => grouped[c].reduce((a,r)=>a+r.savings,0));
    barMeta = active.map(c => ({ trafficLight: worstStatus(grouped[c]) }));
    clickHandler = (idx) => {
      const c = active[idx];
      state.country = c; countryFilter.value = c; state.entity = 'ALL'; refreshEntityOptions(); render();
    };
  } else if (state.entity === 'ALL'){
    level = 'entity';
    drillBack.classList.remove('hidden');
    drillBackLabel.textContent = 'All Countries';
    chartTitle.textContent = 'Savings by Entity / Plant — ' + (countryName[state.country] || state.country);
    chartSubtitle.textContent = 'Click a bar to drill into measure owners · dot glow = rollup status';
    const entList = countryEntities[state.country] || [];
    const grouped = {};
    entList.forEach(e => grouped[e] = []);
    filtered.forEach(r => { if(grouped[r.entity]) grouped[r.entity].push(r); });
    const active = entList.filter(e => grouped[e] && grouped[e].length);
    labels = active.map(e => e);
    dataValues = active.map(e => grouped[e].reduce((a,r)=>a+r.savings,0));
    barMeta = active.map(e => ({ trafficLight: worstStatus(grouped[e]) }));
    clickHandler = (idx) => {
      const e = active[idx];
      state.entity = e; entityFilter.value = e; render();
    };
  } else {
    level = 'responsible';
    drillBack.classList.remove('hidden');
    drillBackLabel.textContent = countryName[state.country] || state.country;
    chartTitle.textContent = 'Savings by Measure Responsible — ' + state.entity;
    chartSubtitle.textContent = 'Click a bar for the full measure record';
    const grouped = {};
    filtered.forEach(r => { (grouped[r.responsible] = grouped[r.responsible] || []).push(r); });
    const names = Object.keys(grouped);
    labels = names.map(n => {
      const parts = n.split(', ');
      return parts.length > 1 ? parts.pop() : n;
    });
    dataValues = names.map(n => grouped[n].reduce((a,r)=>a+r.savings,0));
    barMeta = names.map(n => ({ trafficLight: worstStatus(grouped[n]) }));
    clickHandler = (idx) => { openDrawer(grouped[names[idx]][0]); };
  }

  const n = labels.length;
  const thickness = n <= 6 ? 52 : (n <= 12 ? 40 : (n <= 20 ? 24 : 14));
  const maxThickness = n <= 6 ? 68 : (n <= 12 ? 54 : (n <= 20 ? 30 : 18));
  const perItem = n <= 6 ? 130 : (n <= 12 ? 92 : (n <= 20 ? 56 : 40));
  const minWidth = chartScroll.clientWidth;
  inner.style.width = Math.max(minWidth, n * perItem) + 'px';

  if (chart) chart.destroy();
  chart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: dataValues,
        backgroundColor: (ctx) => {
          const c = ctx.chart.ctx;
          const g = c.createLinearGradient(0,0,0,300);
          g.addColorStop(0, '#3a7cc4');
          g.addColorStop(1, '#245DA7');
          return g;
        },
        borderRadius: 8,
        borderSkipped: false,
        barThickness: thickness,
        maxBarThickness: maxThickness,
        hoverBackgroundColor: '#1a4578'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 10 } },
      interaction: {
        mode: 'index',
        intersect: false,
      },
      onClick: (evt, elements) => { if (elements.length) clickHandler(elements[0].index); },
      onHover: (evt, elements) => { evt.native.target.style.cursor = elements.length ? 'pointer' : 'default'; },
      plugins: {
        legend: { display:false },
        tooltip: {
          backgroundColor:'#1d1d1f',
          titleFont:{family:'Inter',weight:'700', size:12.5},
          bodyFont:{family:'Inter', size:12},
          padding:10,
          cornerRadius:10,
          displayColors:false,
          callbacks: {
            title: (items) => level === 'country' ? (countryName[labels[items[0].dataIndex]] || labels[items[0].dataIndex]) : labels[items[0].dataIndex],
            label: (item) => {
              const base = [`Savings: ${item.raw.toFixed(1)} TEUR`];
              base.push(level === 'responsible' ? `Status: ${barMeta[item.dataIndex].trafficLight} · click for details` : 'Click to drill down →');
              return base;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display:false },
          ticks: { font:{family:'Inter', size:11, weight:'700'}, color:'#6e6e73' },
          border: { color:'#e6e6ea' }
        },
        y: {
          grid: { color:'#eeeef1' },
          ticks: { font:{family:'Inter', size:10.5}, color:'#6e6e73', callback: v => v + 'k' },
          border: { display:false }
        }
      }
    },
    plugins: [dotPlugin]
  });
  chart._barMeta = barMeta;
}

/* ---------------------------------------------------------
   Drawer
--------------------------------------------------------- */
function generateStepNodes(containerId, activeIdx) {
  const container = document.getElementById(containerId);
  // remove old nodes
  const oldNodes = container.querySelectorAll('.step-node-wrapper');
  oldNodes.forEach(node => node.remove());
  
  for (let i = 0; i < 5; i++) {
    const wrapper = document.createElement('div');
    wrapper.className = 'step-node-wrapper';
    
    const node = document.createElement('div');
    node.className = 'step-node' + (i <= activeIdx ? ' active' : '');
    node.textContent = i + 1;
    
    const label = document.createElement('div');
    label.className = 'step-label';
    label.textContent = 'HG' + (i + 1);
    
    wrapper.appendChild(node);
    wrapper.appendChild(label);
    container.appendChild(wrapper);
  }
}

function openDrawer(r){
  document.getElementById('drawerEyebrow').textContent = (countryName[r.country] || r.country) + ' · ' + r.currency;
  document.getElementById('drawerTitle').textContent = r.entity;
  document.getElementById('drawerLightDot').style.background = lightColor[r.trafficLight] || lightColor.Green;
  document.getElementById('drawerLightLabel').textContent = r.trafficLight + ' status';
  document.getElementById('drawerStatus').textContent = r.status;
  document.getElementById('drawerSavings').textContent = r.savings.toFixed(1) + ' TEUR';
  document.getElementById('drawerCategory').textContent = r.category;
  document.getElementById('drawerResponsible').textContent = r.responsible;
  document.getElementById('drawerContact').textContent = r.contact;
  document.getElementById('drawerPlant').textContent = r.entity;
  document.getElementById('drawerArea').textContent = r.logArea;
  document.getElementById('drawerCurrency').textContent = r.currency;
  document.getElementById('drawerCountry').textContent = countryName[r.country] || r.country;
  document.getElementById('drawerSection').textContent = r.section;

  const actualIdx = states.indexOf(r.actualState);
  const targetIdx = states.indexOf(r.targetState);
  document.getElementById('drawerActualLabel').textContent = r.actualState;
  document.getElementById('drawerTargetLabel').textContent = r.targetState;
  
  // Calculate percentage width for the line
  // 5 nodes mean 4 segments. 1 segment = 25%
  document.getElementById('actualLineFill').style.width = (actualIdx * 25) + '%';
  document.getElementById('targetLineFill').style.width = (targetIdx * 25) + '%';
  
  generateStepNodes('actualStepTrack', actualIdx);
  generateStepNodes('targetStepTrack', targetIdx);

  document.getElementById('drawer').classList.remove('translate-x-full');
  document.getElementById('backdrop').classList.remove('opacity-0','pointer-events-none');
}
function closeDrawer(){
  document.getElementById('drawer').classList.add('translate-x-full');
  document.getElementById('backdrop').classList.add('opacity-0','pointer-events-none');
}
document.getElementById('closeDrawer').addEventListener('click', closeDrawer);
document.getElementById('backdrop').addEventListener('click', closeDrawer);

/* ---------------------------------------------------------
   Breadcrumb
--------------------------------------------------------- */
function renderBreadcrumb(){
  const bc = document.getElementById('breadcrumb');
  let html = `<span>Home</span><span class="text-[#c9c9ce]">/</span><span>APAC</span><span class="text-[#c9c9ce]">/</span>`;
  if (state.country === 'ALL'){
    html += `<span class="text-[var(--ink)] font-medium">FY2026 Savings Dashboard</span>`;
  } else if (state.entity === 'ALL'){
    html += `<span class="crumb-btn cursor-pointer" id="bcAll">FY2026 Savings Dashboard</span><span class="text-[#c9c9ce]">/</span><span class="text-[var(--ink)] font-medium">${countryName[state.country] || state.country}</span>`;
  } else {
    html += `<span class="crumb-btn cursor-pointer" id="bcAll">FY2026 Savings Dashboard</span><span class="text-[#c9c9ce]">/</span><span class="crumb-btn cursor-pointer" id="bcCountry">${countryName[state.country] || state.country}</span><span class="text-[#c9c9ce]">/</span><span class="text-[var(--ink)] font-medium">${state.entity}</span>`;
  }
  bc.innerHTML = html;
  const bcAll = document.getElementById('bcAll');
  if (bcAll) bcAll.addEventListener('click', () => { state.country='ALL'; state.entity='ALL'; countryFilter.value='ALL'; refreshEntityOptions(); render(); });
  const bcCountry = document.getElementById('bcCountry');
  if (bcCountry) bcCountry.addEventListener('click', () => { state.entity='ALL'; entityFilter.value='ALL'; render(); });
}

/* ---------------------------------------------------------
   Master render
--------------------------------------------------------- */
function render(){
  const filtered = getFiltered();
  const total = filtered.reduce((a,r)=>a+r.savings,0);
  animateCount(document.getElementById('kpiValue'), total);
  
  // renderTargetBar removed

  renderSummaryCards(filtered);
  renderBreadcrumb();

  const emptyState = document.getElementById('emptyState');
  const chartScroll = document.getElementById('chartScroll');
  if (!filtered.length){
    chartScroll.classList.add('hidden');
    emptyState.classList.remove('hidden');
  } else {
    chartScroll.classList.remove('hidden');
    emptyState.classList.add('hidden');
    buildChart(filtered);
  }
}

window.addEventListener('resize', () => { if(!document.getElementById('emptyState').classList.contains('hidden')) return; buildChart(getFiltered()); });
