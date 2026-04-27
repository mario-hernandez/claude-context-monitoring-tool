// ─── Config ───────────────────────────────────────────────────────────────────
const TOOL_COLORS={
  Read:'#3fb950',Write:'#fb923c',Edit:'#fb923c',MultiEdit:'#fb923c',
  Bash:'#f85149',Grep:'#39c5cf',Glob:'#39c5cf',
  Task:'#bc8cff',Agent:'#bc8cff',
  WebFetch:'#e3b341',WebSearch:'#e3b341',
  _default:'#484f58'
};
const TOOL_ICONS={
  Read:'R',Write:'W',Edit:'E',MultiEdit:'M',Bash:'$',Grep:'/',Glob:'*',
  Task:'T',Agent:'A',WebFetch:'↗',WebSearch:'⌕',_default:'·'
};
const LIM=200000;
// Layout constants — pill-card style
const MARGIN_TOP=52;     // space for column headers
const MARGIN_BOT=32;
const NODE_H=36;         // pill height
const NODE_W=170;        // pill width
const NODE_GAP=14;       // gap between pills
const NODE_STEP=NODE_H+NODE_GAP;  // 50px per node
const TRACK_X_OFFSET=16; // vertical track x within column area
const PILL_X_OFFSET=32;  // pill starts this many px right of track
const COL_W=NODE_W+PILL_X_OFFSET+24; // total column width
const COL_PAD=20;        // left margin for first column

let sid=new URLSearchParams(location.search).get('session')||'';
let lastVer=-1;
let firstRender=true;

function tc(name){return TOOL_COLORS[name]||TOOL_COLORS._default}
function ti(name){return TOOL_ICONS[name]||TOOL_ICONS._default}
function fmt(n){return(n||0).toLocaleString()}
function pct(a,b){return b?((a/b)*100).toFixed(1)+'%':'0%'}
function trunc(s,n){return s&&s.length>n?s.slice(0,n)+'…':s||''}

// ─── Legend ───────────────────────────────────────────────────────────────────
(()=>{
  const items=[['Bash','$'],['Read','R'],['Edit','E'],['Agent/Task','A'],['Grep','*'],['Web','↗'],['Other','·']];
  const colors=[tc('Bash'),tc('Read'),tc('Edit'),tc('Agent'),tc('Grep'),tc('WebFetch'),TOOL_COLORS._default];
  document.getElementById('leg').innerHTML=items.map(([l],i)=>
    `<div class="leg-item"><div class="leg-dot" style="background:${colors[i]}"></div>${l}</div>`
  ).join('');
})();

// ─── Bar rendering ─────────────────────────────────────────────────────────────
function renderCWBar(cw,fillId,txtId,isSidebar){
  if(!cw)return;
  const tot=cw.total_used||0,lim=cw.limit||LIM;
  const p=Math.min(tot/lim,1);
  const cr=cw.cache_read_input_tokens||0,cc=cw.cache_creation_input_tokens||0;
  const inp=cw.input_tokens||0,out=cw.output_tokens||0;
  const sum=cr+cc+inp+out||1;
  document.getElementById(fillId).innerHTML=
    `<div class="seg-cr" style="width:${(cr/sum*p*100).toFixed(2)}%"></div>`+
    `<div class="seg-cc" style="width:${(cc/sum*p*100).toFixed(2)}%"></div>`+
    `<div class="seg-in" style="width:${(inp/sum*p*100).toFixed(2)}%"></div>`+
    `<div class="seg-out" style="width:${(out/sum*p*100).toFixed(2)}%"></div>`;
  const el=document.getElementById(txtId);
  const warn=p>.85;
  el.className=(isSidebar?'meter-label':'cw-text')+(warn?' warn':'');
  el.textContent=`${fmt(tot)} / ${fmt(lim)} (${pct(tot,lim)})`;
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────
function renderSidebar(st){
  renderCWBar(st.context_window,'smeter','smtxt',true);
  const cw=st.context_window||{};
  const rows=[
    ['#1d4ed8','Cache read',cw.cache_read_input_tokens||0],
    ['#3b82f6','Cache create',cw.cache_creation_input_tokens||0],
    ['#94a3b880','Input',cw.input_tokens||0],
    ['#fb923c','Output',cw.output_tokens||0],
  ];
  document.getElementById('bkd').innerHTML=rows.map(([c,l,v])=>
    `<div class="bkd-dot" style="background:${c}"></div><span>${l}</span><span class="bkd-val">${fmt(v)}</span>`
  ).join('');
  const subs=Object.values(st.subagents||{});
  const sl=document.getElementById('subs');
  if(!subs.length){sl.innerHTML='<div class="empty-state">No subagents yet</div>';return;}
  sl.innerHTML=subs.map(a=>{
    const tok=a.context?.total_used||0;
    const p=Math.min(tok/LIM*100,100).toFixed(1);
    const nodes=a.nodes?.length||0;
    return `<div class="agent-card">
      <div class="agent-type">${a.type||'subagent'}</div>
      <div class="agent-desc" title="${a.description||''}">${trunc(a.description||a.id,42)}</div>
      <div class="agent-bar"><div class="agent-bar-fill" style="width:${p}%"></div></div>
      <div class="agent-tokens">${fmt(tok)} tokens · ${nodes} calls</div>
    </div>`;
  }).join('');
}

// ─── Graph ────────────────────────────────────────────────────────────────────
function renderGraph(st){
  const svg=document.getElementById('graph');
  const scroll=document.getElementById('scroll-area');

  // Build agent list: main first, then subagents in order
  const agents=['main',...Object.keys(st.subagents||{})];
  const agIdx={};agents.forEach((a,i)=>{agIdx[a]=i;});
  const colX=aid=>COL_PAD+agIdx[aid]*COL_W;  // left edge of column area
  const trackX=aid=>colX(aid)+TRACK_X_OFFSET; // vertical line x
  const pillX=aid=>colX(aid)+PILL_X_OFFSET;   // pill left edge

  // All nodes sorted oldest→newest (oldest = large y, newest = small y)
  const getNodes=aid=>{
    const ag=aid==='main'?st.main:(st.subagents||{})[aid];
    return(ag?.nodes||[]).map(n=>({n,aid}));
  };
  const allPairs=agents.flatMap(getNodes).sort((a,b)=>(a.n.ts||0)-(b.n.ts||0));
  const total=allPairs.length;

  if(!total){
    const svgW=Math.max(500,agents.length*COL_W+COL_PAD*2);
    const svgH=300;
    svg.dataset.baseW=svgW;svg.dataset.baseH=svgH;
    svg.setAttribute('width',svgW);svg.setAttribute('height',svgH);
    svg.setAttribute('viewBox',`0 0 ${svgW} ${svgH}`);
    svg.innerHTML=`<text x="${svgW/2}" y="150" fill="#484f58" font-size="14" text-anchor="middle" font-family="sans-serif">Waiting for tool calls…</text>`;
    return;
  }

  // Assign y-positions: newest at top (MARGIN_TOP), oldest at bottom
  const nodeY={};
  allPairs.forEach(({n},i)=>{
    // i=0 oldest → bottom; i=total-1 newest → top
    nodeY[n.uuid]=MARGIN_TOP+(total-1-i)*NODE_STEP;
  });

  const svgH=MARGIN_TOP+(total-1)*NODE_STEP+NODE_H+MARGIN_BOT;
  const svgW=Math.max(600,agents.length*COL_W+COL_PAD*2+32);

  let out='';

  // ── Column headers ──────────────────────────────────────────────────────
  agents.forEach(aid=>{
    const tx=trackX(aid);
    const ag=aid==='main'?st.main:(st.subagents||{})[aid];
    const label=aid==='main'?'main':((ag?.type||'agent').slice(0,16));
    const nodeCount=(ag?.nodes||[]).length;
    // Header badge
    out+=`<rect x="${tx-10}" y="4" width="${NODE_W+20}" height="28" rx="6" fill="#21262d" stroke="#30363d" stroke-width="1"/>`;
    out+=`<text x="${tx+NODE_W/2-10}" y="22" fill="#e6edf3" font-size="12" font-weight="600" text-anchor="middle" font-family="sans-serif">${label}</text>`;
    if(nodeCount){
      out+=`<text x="${tx+NODE_W-5}" y="22" fill="#484f58" font-size="10" text-anchor="end" font-family="monospace">${nodeCount}</text>`;
    }
  });

  // ── Vertical track lines ────────────────────────────────────────────────
  agents.forEach(aid=>{
    const ag=aid==='main'?st.main:(st.subagents||{})[aid];
    const agNodes=(ag?.nodes||[]);
    if(!agNodes.length)return;
    const sorted=[...agNodes].sort((a,b)=>(a.ts||0)-(b.ts||0));
    const yTop=nodeY[sorted[sorted.length-1].uuid];
    const yBot=nodeY[sorted[0].uuid]+NODE_H/2;
    const tx=trackX(aid);
    const lc=aid==='main'?'#30363d':'#2d1f4a';
    out+=`<line x1="${tx}" y1="${yTop+NODE_H/2}" x2="${tx}" y2="${yBot}" stroke="${lc}" stroke-width="2" stroke-linecap="round"/>`;
  });

  // ── Branch edges (Agent → subagent) ────────────────────────────────────
  for(const edge of(st.edges||[])){
    if(!edge.to_agent||nodeY[edge.from_node]===undefined)continue;
    const fromTX=trackX('main');
    const fromY=nodeY[edge.from_node]+NODE_H/2;
    const sub=(st.subagents||{})[edge.to_agent];
    if(!sub)continue;
    const sn=[...(sub.nodes||[])].sort((a,b)=>(a.ts||0)-(b.ts||0));
    if(!sn.length)continue;
    const toTX=trackX(edge.to_agent);
    const toY=nodeY[sn[sn.length-1].uuid]+NODE_H/2;
    const mx=(fromTX+toTX)/2;
    out+=`<path d="M${fromTX},${fromY} C${mx},${fromY} ${mx},${toY} ${toTX},${toY}"
      fill="none" stroke="#bc8cff" stroke-width="2" stroke-dasharray="5,3" opacity="0.5"/>`;
    // Small arrow endpoint
    out+=`<circle cx="${toTX}" cy="${toY}" r="4" fill="#bc8cff" opacity="0.7"/>`;
  }

  // ── Node pills ──────────────────────────────────────────────────────────
  for(const {n,aid} of allPairs){
    const y=nodeY[n.uuid];
    if(y===undefined)continue;
    const tx=trackX(aid);
    const px=pillX(aid);
    const col=tc(n.tool_name);
    const icon=ti(n.tool_name);
    const pend=n.status==='pending';
    const err=n.status==='error';

    // Track connector dot
    out+=`<circle cx="${tx}" cy="${y+NODE_H/2}" r="5" fill="${col}" opacity="${pend?.4:1}"/>`;
    if(pend){
      out+=`<circle cx="${tx}" cy="${y+NODE_H/2}" r="5" fill="${col}" class="is-pending" opacity=".6"/>`;
    }

    // Horizontal connector line from track to pill
    out+=`<line x1="${tx+5}" y1="${y+NODE_H/2}" x2="${px}" y2="${y+NODE_H/2}" stroke="${col}" stroke-width="1.5" opacity=".4"/>`;

    // Pill background
    const pillCls=pend?'is-pending':'';
    const bgOpacity=pend?.06:.12;
    out+=`<rect class="${pillCls}" x="${px}" y="${y}" width="${NODE_W}" height="${NODE_H}" rx="6"
      fill="${col}" fill-opacity="${bgOpacity}"
      stroke="${col}" stroke-opacity="${err?.9:.35}" stroke-width="${err?2:1}"/>`;

    // Color accent bar (left)
    out+=`<rect x="${px}" y="${y}" width="4" height="${NODE_H}" rx="3" fill="${col}"/>`;

    // Icon badge
    out+=`<rect x="${px+8}" y="${y+8}" width="20" height="20" rx="4" fill="${col}" fill-opacity=".18"/>`;
    out+=`<text x="${px+18}" y="${y+22}" fill="${col}" font-size="11" font-weight="700" text-anchor="middle" font-family="monospace">${icon}</text>`;

    // Tool name
    out+=`<text x="${px+34}" y="${y+14}" fill="${col}" font-size="12" font-weight="600" font-family="sans-serif" dominant-baseline="middle">${n.tool_name||'unknown'}</text>`;

    // Summary
    const sumText=trunc(n.tool_input_summary||'',22);
    if(sumText){
      out+=`<text x="${px+34}" y="${y+26}" fill="#6e7681" font-size="10" font-family="monospace" dominant-baseline="middle">${sumText}</text>`;
    }

    // Duration badge (top-right of pill)
    if(n.duration_ms!=null){
      const dur=n.duration_ms>=1000?(n.duration_ms/1000).toFixed(1)+'s':n.duration_ms+'ms';
      out+=`<text x="${px+NODE_W-8}" y="${y+13}" fill="#484f58" font-size="9" text-anchor="end" font-family="monospace">${dur}</text>`;
    }

    // Status indicator (bottom-right)
    const statusColor=err?'#f85149':pend?'#e3b341':'#3fb950';
    out+=`<circle cx="${px+NODE_W-8}" cy="${y+NODE_H-8}" r="3.5" fill="${statusColor}" opacity="${pend?.6:1}"/>`;

    // Invisible hit area for tooltip
    out+=`<rect x="${px}" y="${y}" width="${NODE_W}" height="${NODE_H}" rx="6" fill="transparent"
      data-uuid="${n.uuid}" data-tool="${n.tool_name||''}"
      data-sum="${encodeURIComponent(n.tool_input_summary||'')}"
      data-dur="${n.duration_ms||''}" data-st="${n.status}" style="cursor:pointer"/>`;
  }

  // Store base dimensions for zoom (zoom scales these)
  svg.dataset.baseW=svgW;
  svg.dataset.baseH=svgH;
  const z=window._zoom?window._zoom():1;
  svg.setAttribute('width',Math.round(svgW*z));
  svg.setAttribute('height',Math.round(svgH*z));
  svg.setAttribute('viewBox',`0 0 ${svgW} ${svgH}`);
  svg.innerHTML=out;

  // ── Tooltip ──────────────────────────────────────────────────────────────
  const tip=document.getElementById('tooltip');
  svg.querySelectorAll('rect[data-uuid]').forEach(el=>{
    el.addEventListener('mousemove',e=>{
      const tool=el.dataset.tool;
      const sum=decodeURIComponent(el.dataset.sum||'');
      const dur=el.dataset.dur;
      const st2=el.dataset.st;
      const statusCls=st2==='ok'?'tt-ok':st2==='error'?'tt-err':'tt-pend';
      tip.innerHTML=
        `<div class="tt-name" style="color:${tc(tool)}">${tool||'unknown'}</div>`+
        (sum?`<div class="tt-sum">${sum.slice(0,260)}</div>`:'')+
        `<div class="tt-row">`+
        (dur?`<span class="tt-dur">⏱ ${dur}ms</span>`:'<span class="tt-dur">pending</span>')+
        `<span class="${statusCls}">● ${st2||'?'}</span></div>`;
      tip.style.display='block';
      const left=Math.min(e.clientX+16,window.innerWidth-340);
      tip.style.left=left+'px';
      tip.style.top=(e.clientY-8)+'px';
    });
    el.addEventListener('mouseleave',()=>{tip.style.display='none';});
  });

  // Only scroll to top on first render; preserve position on updates
  if(firstRender){scroll.scrollTop=0;firstRender=false;}
}

// ─── Main render ──────────────────────────────────────────────────────────────
function render(st){
  if(!st||st.error)return;
  const changed=st.version!==lastVer;
  // Always update header (cheap)
  document.getElementById('chip').textContent=st.session_id||sid;
  document.getElementById('dot').className='live-dot';
  renderCWBar(st.context_window,'hfill','htxt',false);
  if(!changed)return;  // skip heavy graph/sidebar re-render if nothing changed
  lastVer=st.version;
  renderSidebar(st);
  renderGraph(st);
}

async function fetchState(){
  if(!sid)return;
  try{
    const r=await fetch('/api/state?session='+encodeURIComponent(sid));
    if(!r.ok)throw new Error(r.status);
    render(await r.json());
  }catch{
    document.getElementById('dot').className='live-dot stale';
  }
}

function setupSSE(){
  if(!sid){
    document.getElementById('chip').textContent='No session — open with ?session=<id>';
    return;
  }
  const connect=()=>{
    const es=new EventSource('/api/stream?session='+encodeURIComponent(sid));
    es.onmessage=()=>fetchState();
    es.onerror=()=>{
      es.close();
      document.getElementById('dot').className='live-dot stale';
      setTimeout(connect,4000);
    };
  };
  connect();
}

// ─── Zoom ─────────────────────────────────────────────────────────────────────
(()=>{
  let zoom=1;
  const MIN=0.12,MAX=2.5,STEP=0.12;
  const wrap=document.getElementById('graph-wrap');
  const lbl=document.getElementById('zoom-label');

  function applyZoom(){
    // Scale the SVG element via width/height attributes (keeps scroll range correct)
    const svg=document.getElementById('graph');
    const bw=parseFloat(svg.dataset.baseW||svg.getAttribute('width')||600);
    const bh=parseFloat(svg.dataset.baseH||svg.getAttribute('height')||400);
    svg.setAttribute('width',Math.round(bw*zoom));
    svg.setAttribute('height',Math.round(bh*zoom));
    lbl.textContent=Math.round(zoom*100)+'%';
  }

  function zoomTo(z){zoom=Math.max(MIN,Math.min(MAX,z));applyZoom();}
  function zoomFit(){
    const svg=document.getElementById('graph');
    const bw=parseFloat(svg.dataset.baseW||svg.getAttribute('width')||600);
    const bh=parseFloat(svg.dataset.baseH||svg.getAttribute('height')||400);
    const scroll=document.getElementById('scroll-area');
    const aw=scroll.clientWidth,ah=scroll.clientHeight-40;
    zoomTo(Math.min(aw/bw,ah/bh));
    scroll.scrollTop=0;scroll.scrollLeft=0;
  }

  document.getElementById('zoom-in').addEventListener('click',()=>zoomTo(zoom+STEP));
  document.getElementById('zoom-out').addEventListener('click',()=>zoomTo(zoom-STEP));
  document.getElementById('zoom-fit').addEventListener('click',zoomFit);

  // Ctrl/Cmd + scroll
  document.getElementById('scroll-area').addEventListener('wheel',e=>{
    if(!e.ctrlKey&&!e.metaKey)return;
    e.preventDefault();
    zoomTo(zoom+(e.deltaY<0?STEP:-STEP));
  },{passive:false});

  // Expose so renderGraph can tag base dimensions
  window._zoomApply=applyZoom;
  window._zoom=()=>zoom;
})();

// ─── Resizable sidebar ────────────────────────────────────────────────────────
(()=>{
  const resizer=document.getElementById('resizer');
  const sidebar=document.getElementById('sidebar');
  let dragging=false;
  resizer.addEventListener('mousedown',e=>{
    dragging=true;
    resizer.classList.add('active');
    document.body.style.cursor='col-resize';
    document.body.style.userSelect='none';
    e.preventDefault();
  });
  document.addEventListener('mousemove',e=>{
    if(!dragging)return;
    const maxW=Math.floor(window.innerWidth*.75);
    const newW=Math.max(200,Math.min(maxW,window.innerWidth-e.clientX));
    sidebar.style.width=newW+'px';
  });
  document.addEventListener('mouseup',()=>{
    if(!dragging)return;
    dragging=false;
    resizer.classList.remove('active');
    document.body.style.cursor='';
    document.body.style.userSelect='';
  });
})();

setupSSE();
fetchState();
setInterval(fetchState,3000);