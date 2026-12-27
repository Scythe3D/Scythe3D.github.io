const M={
boom:["Top Work","Boomerang Mania","<p>A video game built in Godot with a three-person team during a 12-hour Hack Club Haven hackathon.</p><p>We had little Godot experience, so we debugged, adapted our plan, and got the game playable. It placed in the top three and was our first hackathon project.</p>"],
ftc:["Team Project","Mather RoboRangers — FTC Team 37422","<p>Co-Founder &amp; Team Lead of Mather High School's first FIRST Tech Challenge team. I help coordinate meetings and build timelines while supporting robot design, building, programming, recruitment, and team organization.</p><p><strong>Rookie season snapshot — Dec. 27, 2026:</strong> 7–3–0 after 10 official matches; 11th of 52 Chicago teams and 2nd among Chicago rookie teams. The team had not yet qualified for the next level at that snapshot.</p><p>For current team information, visit the <a class='l' href='https://robo-rangers.my.canva.site/' target='_blank' rel='noopener noreferrer'>RoboRangers team website ↗</a>.</p>"],
d4a:["Program","Data4All HS Bridge Workshop","<p>Completed the University of Chicago Data Science Institute's multi-week Saturday workshop (Sept. to Nov. 2026).</p><p>I used Python, Pandas, and statistics to explore public-health datasets, worked with a mentor, and presented my findings.</p>"],
ds:["Program","Digital Scholars Program","<p>Completed the Data Science cohort and earned two Data Science Discoveries certifications, with hands-on Python, statistics, and Jupyter Notebooks. The NBA capstone came out of this program.</p>"]};
const V=[...document.querySelectorAll('[data-view]')],mod=document.getElementById('mod');
function route(){const h=location.hash.slice(1);const t=document.getElementById(h);V.forEach(v=>v.classList.remove('on'));(t&&t.dataset.view!==undefined?t:document.getElementById('home')).classList.add('on');window.scrollTo(0,0)}
addEventListener('hashchange',route);route();
document.addEventListener('click',e=>{
 const m=e.target.closest('[data-m]');if(m&&m.dataset.m==='nba'){location.hash='nba';return}if(m){const d=M[m.dataset.m];mk.textContent=d[0];mt.textContent=d[1];mb.innerHTML=d[2];mod.classList.add('on');return}
 const s=e.target.closest('[data-s]');if(s){document.getElementById('pick').style.display=s.dataset.s?'none':'';['top','oth'].forEach(i=>document.getElementById(i).classList.toggle('on',i===s.dataset.s));return}
 if(e.target===mod||e.target.closest('.x'))mod.classList.remove('on')});
let lastModalTrigger=null;
document.addEventListener('click',e=>{
 const trigger=e.target.closest('[data-m]');
 if(trigger&&trigger.dataset.m!=='nba'&&mod.classList.contains('on')){
  lastModalTrigger=trigger;mod.setAttribute('aria-hidden','false');
  const close=mod.querySelector('.x');if(close)close.focus();
 }
 if(e.target===mod||e.target.closest('.x')){
  mod.setAttribute('aria-hidden','true');if(lastModalTrigger)lastModalTrigger.focus();
 }
});
document.addEventListener('keydown',e=>{
 if(!mod.classList.contains('on'))return;
 if(e.key==='Escape'){mod.classList.remove('on');mod.setAttribute('aria-hidden','true');if(lastModalTrigger)lastModalTrigger.focus();return}
 if(e.key==='Tab'){
  const items=[...mod.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);
  if(!items.length)return;
  const first=items[0],last=items[items.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 }
});

/* Interactive lab: fictional sample data for UI demonstration only. */
const demoPlayers=[
{name:"Avery Brooks",team:"North",points:28.4,assists:6.2,rebounds:5.1},
{name:"Jordan Ellis",team:"Metro",points:24.1,assists:8.7,rebounds:4.4},
{name:"Cameron Price",team:"Coast",points:21.8,assists:4.1,rebounds:9.3},
{name:"Riley Morgan",team:"North",points:19.6,assists:5.5,rebounds:7.8},
{name:"Taylor Reed",team:"Metro",points:17.9,assists:7.2,rebounds:3.8},
{name:"Quinn Hayes",team:"Coast",points:16.3,assists:3.4,rebounds:8.6},
{name:"Casey Lane",team:"North",points:14.7,assists:2.8,rebounds:6.1},
{name:"Drew Parker",team:"Metro",points:12.5,assists:5.9,rebounds:4.9},
{name:"Skyler James",team:"Coast",points:10.8,assists:1.9,rebounds:5.7},
{name:"Alex Rowan",team:"North",points:8.6,assists:3.1,rebounds:3.2}
];
const metricLabels={points:"Points per game",assists:"Assists per game",rebounds:"Rebounds per game"};
function renderPlayerLab(){
 const body=document.getElementById('player-rows');if(!body)return;
 const query=document.getElementById('player-search').value.trim().toLowerCase();
 const metric=document.getElementById('player-metric').value;
 const direction=document.getElementById('player-sort').value;
 const rows=demoPlayers.filter(p=>(p.name+" "+p.team).toLowerCase().includes(query)).sort((a,b)=>direction==="desc"?b[metric]-a[metric]:a[metric]-b[metric]);
 document.getElementById('player-count').textContent=rows.length;
 const avg=rows.length?rows.reduce((sum,p)=>sum+p[metric],0)/rows.length:0;
 document.getElementById('player-average').textContent=rows.length?avg.toFixed(1):"—";
 document.getElementById('player-leader').textContent=rows.length?rows[0].name.split(" ")[0]+" ("+rows[0][metric].toFixed(1)+")":"—";
 body.innerHTML=rows.map(p=>"<tr><td>"+p.name+"</td><td>"+p.team+"</td><td>"+p.points.toFixed(1)+"</td><td>"+p.assists.toFixed(1)+"</td><td>"+p.rebounds.toFixed(1)+"</td></tr>").join("");
 const chart=document.getElementById('player-chart');const max=Math.max(1,...rows.map(p=>p[metric]));
 chart.innerHTML=rows.map(p=>'<div class="lab-bar"><strong>'+p[metric].toFixed(1)+'</strong><i style="height:'+Math.max(3,p[metric]/max*125)+'px"></i><span>'+p.name.split(" ")[0]+'</span></div>').join("");
 chart.setAttribute('aria-label',metricLabels[metric]+" bar chart, "+rows.length+" fictional sample players");
}
["player-search","player-metric","player-sort"].forEach(id=>{const el=document.getElementById(id);if(el)el.addEventListener(id==="player-search"?"input":"change",renderPlayerLab)});
const playerReset=document.getElementById('player-reset');if(playerReset)playerReset.addEventListener('click',()=>{document.getElementById('player-search').value="";document.getElementById('player-metric').value="points";document.getElementById('player-sort').value="desc";renderPlayerLab()});
renderPlayerLab();
function renderRegressionLab(){
 const box=document.getElementById('player-scatter');if(!box)return;
 const xKey=document.getElementById('player-x').value,yKey=document.getElementById('player-y').value;
 const xs=demoPlayers.map(p=>p[xKey]),ys=demoPlayers.map(p=>p[yKey]),n=xs.length;
 const mx=xs.reduce((a,b)=>a+b,0)/n,my=ys.reduce((a,b)=>a+b,0)/n;
 const cov=xs.reduce((s,x,i)=>s+(x-mx)*(ys[i]-my),0);
 const vx=xs.reduce((s,x)=>s+(x-mx)**2,0),vy=ys.reduce((s,y)=>s+(y-my)**2,0);
 const slope=vx?cov/vx:0,intercept=my-slope*mx,r=(vx&&vy)?cov/Math.sqrt(vx*vy):0,r2=r*r;
 document.getElementById('player-correlation').textContent=r.toFixed(3);
 document.getElementById('player-slope').textContent=slope.toFixed(3);
 document.getElementById('player-r2').textContent=r2.toFixed(3);
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const W=680,H=280,L=54,R=18,T=16,B=48,innerW=W-L-R,innerH=H-T-B;
 const sx=x=>L+(x-minX)/(maxX-minX||1)*innerW,sy=y=>T+innerH-(y-minY)/(maxY-minY||1)*innerH;
 const clampY=y=>Math.max(minY,Math.min(maxY,y));
 const ticks=Array.from({length:5},(_,i)=>i/4);
 const grid=ticks.map(t=>{const y=T+t*innerH;return '<line x1="'+L+'" y1="'+y+'" x2="'+(W-R)+'" y2="'+y+'" stroke="#d8c9bc"/>'}).join("");
 const points=xs.map((x,i)=>'<circle cx="'+sx(x)+'" cy="'+sy(ys[i])+'" r="5" fill="#b03a50"><title>'+demoPlayers[i].name+': '+x.toFixed(1)+', '+ys[i].toFixed(1)+'</title></circle>').join("");
 const x1=sx(minX),x2=sx(maxX),y1=sy(clampY(slope*minX+intercept)),y2=sy(clampY(slope*maxX+intercept));
 box.innerHTML='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Scatterplot of '+metricLabels[xKey]+' versus '+metricLabels[yKey]+'"><rect width="'+W+'" height="'+H+'" fill="#f6f0df"/>'+grid+'<line x1="'+L+'" y1="'+T+'" x2="'+L+'" y2="'+(H-B)+'" stroke="#59484a"/><line x1="'+L+'" y1="'+(H-B)+'" x2="'+(W-R)+'" y2="'+(H-B)+'" stroke="#59484a"/><line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#d4a62d" stroke-width="3"/>'+points+'<text x="'+(W/2)+'" y="'+(H-10)+'" text-anchor="middle" fill="#514448" font-size="12">'+metricLabels[xKey]+'</text><text x="14" y="'+(H/2)+'" transform="rotate(-90 14 '+(H/2)+')" text-anchor="middle" fill="#514448" font-size="12">'+metricLabels[yKey]+'</text></svg>';
}
['player-x','player-y'].forEach(id=>document.getElementById(id).addEventListener('change',renderRegressionLab));
renderRegressionLab();

/* Insertion-sort animation with cancellable runs. */
let sortValues=[],sortRun=0,sortComparisons=0,sortShifts=0;
function makeSortArray(){const n=Number(document.getElementById('sort-size')?.value||20);sortValues=Array.from({length:n},()=>Math.floor(10+Math.random()*90));sortComparisons=0;sortShifts=0;drawSortBars(-1,-1);setSortReadout("Ready")}
function drawSortBars(active,sortedEnd){const box=document.getElementById('sort-bars');if(!box)return;box.innerHTML=sortValues.map((v,i)=>'<div class="sort-bar '+(i===active?'active':i<=sortedEnd?'done':'')+'" style="height:'+Math.max(8,v*1.65)+'px" title="Value '+v+'"></div>').join("");}
function setSortReadout(status){const c=document.getElementById('sort-comparisons'),s=document.getElementById('sort-shifts'),t=document.getElementById('sort-status');if(c)c.textContent=sortComparisons;if(s)s.textContent=sortShifts;if(t)t.textContent=status}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function runInsertionSort(){
 const token=++sortRun;const run=document.getElementById('sort-run');if(run)run.disabled=true;
 const speed=document.getElementById('sort-speed')?.value||"normal";const delay=speed==="slow"?350:speed==="fast"?45:150;
 sortComparisons=0;sortShifts=0;setSortReadout("Sorting…");
 for(let i=1;i<sortValues.length;i++){
  const key=sortValues[i];let j=i-1;
  while(j>=0){
   if(token!==sortRun)return;
   sortComparisons++;drawSortBars(j,i-1);setSortReadout("Comparing");
   await wait(delay);
   if(sortValues[j]<=key)break;
   sortValues[j+1]=sortValues[j];sortShifts++;j--;
   drawSortBars(j,i-1);setSortReadout("Shifting");await wait(delay);
  }
  sortValues[j+1]=key;drawSortBars(-1,i);setSortReadout("Inserting");await wait(delay);
 }
 if(token===sortRun){drawSortBars(sortValues.length-1,sortValues.length-1);setSortReadout("Sorted");if(run)run.disabled=false}
}
const sortNew=document.getElementById('sort-new');if(sortNew)sortNew.addEventListener('click',()=>{sortRun++;const run=document.getElementById('sort-run');if(run)run.disabled=false;makeSortArray()});
const sortRunButton=document.getElementById('sort-run');if(sortRunButton)sortRunButton.addEventListener('click',runInsertionSort);
const sortSize=document.getElementById('sort-size');if(sortSize)sortSize.addEventListener('change',()=>{sortRun++;const run=document.getElementById('sort-run');if(run)run.disabled=false;makeSortArray()});
makeSortArray();
