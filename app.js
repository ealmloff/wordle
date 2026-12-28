const $ = id=>document.getElementById(id);
const upper = word=>word.toUpperCase();
const fmt = (n,d=2)=>n.toFixed(d);
const names=['','one','two','three','four','five'];
const soloScores=new Map();
function solo(word) {
  if (!soloScores.has(word)) soloScores.set(word,evaluate([word]));
  return soloScores.get(word);
}
function strategy(n,key) {
  if(n>1) return data.multiplayer[n-2][key];
  return solo(key==='optimal_answers'?'raise':'soare');
}
const duos=['coast liner','curse talon','snail truce','spire talon','clone tapir','carol suite','cairn slope','coral heist','scone tapir','other snail'].map(s=>s.split(' '));
for(const pair of duos) {
  $('pairPresets').append(new Option(pair.map(upper).join(' + '),pair.join(' ')));
}
const icons={
  play:'M6 4v16l13-8z',pause:'M8 5v14M16 5v14',step:'M5 5v14l10-7zM19 5v14',
  back:'M19 5v14L9 12zM5 5v14', replay:'M3 4v6h6M3.5 10a9 9 0 1 1 1.7 8',
  new:'M3 6h3c5 0 6 12 11 12h4m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-4m4-4c1-2 2-4 4-4h3m-3-3 3 3-3 3',
  mute:'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6m3-9q6 6 0 12'
};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}" ${name==='pause'?'stroke-width="4"':''}/></svg>`;
}
function options(id,choose) {
  $(id).innerHTML=names.slice(1).map((_,i)=>`<button>${i+1}</button>`).join('');
  [...$(id).children].forEach((b,i)=>b.onclick=()=>choose(i+1));
}
function selectSize(id,n) {
  [...$(id).children].forEach((b,i)=>b.setAttribute('aria-pressed',i+1===n));
}
function clean(input) {
  input.value=input.value.replace(/[^a-z]/gi,'').toUpperCase();
  return input.value.toLowerCase();
}
function tiles(word,code) {
  return `<span class="tiles">${decode(code).map((c,i)=>`<b class="c${c}">${upper(word[i])}</b>`).join('')}</span>`;
}

// Live game
let openers, target='peach', report, game, index, timer, speed=1;
let playing=!machine.motion.matches, ready=true, boardVisible=true;
const ctx=$('pool').getContext('2d');
let frame;
function drawPool(before,after,animate) {
  cancelAnimationFrame(frame);
  const keep=new Set(after), previous=new Set(before);
  const start=performance.now();
  function paint(now) {
    const t=animate&&!machine.motion.matches?Math.min(1,(now-start)*speed/680):1;
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    answers.forEach((a,i)=>{
      const x=i%101,y=Math.floor(i/101);
      const alive=keep.has(a);
      const fade=previous.has(a)?Math.max(0,Math.min(1,1-3*t+2*x/100)):0;
      ctx.fillStyle=alive?'#163cff':'#dde3fc';
      ctx.fillRect(16*x,10*y,12,7);
      if(!alive&&fade){
        ctx.fillStyle=`rgba(22,60,255,${fade})`;
        ctx.fillRect(16*x,10*y,12,7);
      }
    });
    if(after.length<=15){
      ctx.strokeStyle=blue;
      ctx.lineWidth=3;
      for(const a of after) {
        const i=answers.indexOf(a);
        ctx.beginPath();
        ctx.arc(16*(i%101)+6,10*Math.floor(i/101)+4,10+(1-t)*22,0,Math.PI*2);
        ctx.stroke();
      }
    }
    if(t<1) frame=requestAnimationFrame(paint);
  }
  paint(start);
}
function renderControls() {
  const row=game[index];
  $('play').innerHTML=playing?icon('pause')+'Pause':icon('play')+'Play';
  $('back').disabled=!ready||index===0;
  $('step').disabled=!ready||row.done;
  $('live').classList.toggle('running',playing&&ready);
  $('live').textContent=!ready?'Editing':row.win?`Solved · ${upper(target)}`:row.done?`Missed · ${upper(target)}`:
    `${playing?'Live':'Paused'} · Round 0${row.round}`;
}
function schedule() {
  clearTimeout(timer);
  renderControls();
  if (!playing||!ready||document.hidden||!boardVisible) return;
  timer=setTimeout(()=>{
    if(game[index].done) randomGame();
    else display(index+1,true);
  },(game[index].done?4400:2100)/speed);
}
function display(next,animate) {
  index=next;
  const row=game[index], prior=game[index-1]?.pool||answers;
  const pool=row.pool;
  machine.paint(game.slice(0,index+1),animate,115/speed);
  drawPool(prior,pool,animate);
  const sizes=[answers.length,...game.slice(0,index+1).map(r=>r.pool.length)];
  $('remaining').textContent=[...new Set(sizes)].map(n=>n.toLocaleString('en-US')).join(' → ');
  const found=pool.slice(0,7).map(upper).join(' · ');
  $('survivors').textContent=row.done?
    `${row.win?'Solved':'Missed'} in ${row.round} round${row.round===1?'':'s'} · ${upper(target)}`:
    `${upper(row.word)}  +${fmt(Math.log2(prior.length/pool.length))} bits  /  ${found}${pool.length>7?' …':''}`;
  $('history').innerHTML=game.slice(0,index+1).map(r=>`<div>R${r.round} · P${r.player} ${tiles(r.word,r.code)} ${r.pool.length} left</div>`).join('');
  schedule();
}
function start(secret,animate=true) {
  target=secret;
  game=simulate(openers,target);
  $('error').textContent='';
  display(0,animate);
}
function randomGame() {
  let next;
  do {next=answers[Math.floor(Math.random()*answers.length)]} while(next===target);
  start(next);
}
function editTeam() {
  let sum=0;
  const words=[...$('inputs').querySelectorAll('input')].map(input=>{
    const word=clean(input), ok=valid.has(word);
    input.setAttribute('aria-invalid',!ok);
    const label=input.nextElementSibling;
    if(ok) {
      const h=solo(word).joint_entropy;
      label.textContent=`${fmt(h,3)} bits${answerSet.has(word)?'':' · guess only'}`;
      sum+=h;
    } else label.textContent=word.length===5?'Not listed':'5 letters';
    return word;
  });
  ready=words.every(w=>valid.has(w));
  for(const id of ['play','new','replay','worst','set']) $(id).disabled=!ready;
  if(!ready) {
    $('stats').textContent='Enter listed words to restart the game.';
    schedule(); return;
  }
  openers=words;
  report=evaluate(words);
  const joint=report.joint_entropy;
  $('stats').textContent=`${fmt(joint)} bits ${words.length>1?`together · ${fmt(sum-joint)} shared · `:'· '}${fmt(report.exp_rem)} avg left`;
  start(target);
}
function load(words,mode='custom',jump=false) {
  if(jump) {
    playing=!machine.motion.matches;
    $('s5').scrollIntoView({block:'start'});
  }
  $('number').textContent=names[words.length];
  document.querySelector('.intro p').textContent=words.length===1?
    'One secret word. Watch each guess narrow the field.':
    'One secret word. Everyone guesses at once, then shares the clues.';
  selectSize('players',words.length);
  $('pairPresets').hidden=words.length!==2;
  $('pairPresets').disabled=words.length!==2;
  $('preset').value=mode;
  $('inputs').innerHTML=words.map((word,i)=>`<label class="slot">
    <input aria-label="Player ${i+1} opener" maxlength="5" spellcheck="false" autocomplete="off" value="${upper(word)}"><small></small></label>`).join('');
  $('inputs').querySelectorAll('input').forEach(input=>{
    input.onfocus=()=>input.select();
    input.oninput=()=>{$('preset').value='custom';editTeam()};
  });
  editTeam();
}
function loadPair(pair,jump=false) {
  load(pair,pair.join(' '),jump);
}
options('players',n=>{
  if(n===2) loadPair(chosen);
  else load(strategy(n,'optimal_answers').words,'optimal_answers');
});
$('preset').onchange=({target:{value}})=>{
  const pair=duos.find(words=>words.join(' ')===value);
  if(pair) {
    choosePair(pair);
    loadPair(pair);
  } else load(strategy($('inputs').childElementCount,value).words,value);
};
for(const id of ['step','back','replay']) $(id).innerHTML=icon(id);
$('new').innerHTML=icon('new')+'New game';
$('sound').innerHTML=icon('mute')+'Sound off';
$('play').onclick=()=>{
  playing=!playing;
  if(playing&&game[index].done) display(0,true);
  else schedule();
};
$('back').onclick=()=>{playing=false;display(index-1,false)};
$('step').onclick=()=>{playing=false;display(index+1,true)};
$('replay').onclick=()=>{playing=true;display(0,true)};
$('speed').onclick=()=>{
  speed=speed===1 ? 2 : speed===2 ? 0.5 : 1;
  $('speed').textContent=speed+'×';
  schedule();
};
$('new').onclick=randomGame;
$('set').onclick=()=>{
  const secret=clean($('secret'));
  if(!answerSet.has(secret)) $('error').textContent='Choose a word from the original answer list.';
  else {
    $('secret').value='';
    start(secret);
  }
};
$('secret').onkeydown=e=>{if(e.key==='Enter') $('set').click()};
$('worst').onclick=()=>start(report.buckets[0].list[0]);
document.addEventListener('visibilitychange',schedule);
new IntersectionObserver(([entry])=>{
  boardVisible=entry.isIntersecting;
  schedule();
}).observe($('board'));

// Shared information
const blue='#163cff';
function text(x,y,label,size=14,color=blue) {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="middle">${label}</text>`;
}
function selectable(id,items,render,choose) {
  $(id).innerHTML=items.map(item=>`<tr>${render(item)}</tr>`).join('');
  [...$(id).rows].forEach((row,i)=>row.onclick=()=>choose(items[i]));
}
function highlight(id,i) {
  [...$(id).rows].forEach((row,j)=>row.classList.toggle('active',i===j));
}
const rivals=['raise','slate'];
let chosen=duos.find(pair=>pair.join(' ')==='other snail'), comparing=false;
loadPair(chosen);
function pairScore([a,b]) {
  const h1=solo(a).joint_entropy, h2=solo(b).joint_entropy;
  const joint=evaluate([a,b]).joint_entropy;
  return {h1,h2,joint,shared:h1+h2-joint};
}
function venn() {
  const [a,b]=comparing?rivals:chosen;
  const {h1,h2,joint,shared}=pairScore([a,b]);
  // Equal areas represent equal bits. Solve for the distance between circle centers.
  const unit=124**2/Math.max(h1,h2);
  const r1=Math.sqrt(h1*unit),r2=Math.sqrt(h2*unit);
  const segment=(r,x)=>r*r*Math.acos(x/r)-x*Math.sqrt(r*r-x*x);
  let lo=Math.abs(r1-r2),hi=r1+r2;
  for(let i=0;i<24;i++){
    const d=(lo+hi)/2,x=(r1*r1-r2*r2+d*d)/(2*d);
    if(segment(r1,x)+segment(r2,d-x)>shared*Math.PI*unit) lo=d;
    else hi=d;
  }
  const dx=(lo+hi)/4;
  const circle=(cx,r)=>`<circle cx="${cx}" cy="174" r="${r}" />`;
  const set=(x,r,side)=>`<g class="set" style="--from:${side*64}px" stroke="${blue}" stroke-width="1.4" fill="#d5ddff" fill-opacity=".52">${circle(x,r)}</g>`;
  $('venn').innerHTML=`
    <defs><clipPath id="overlap">${circle(270-dx,r1)}</clipPath>
      <pattern id="stripe" patternUnits="userSpaceOnUse" width="5" height="5"><path d="M0 5L5 0" stroke="${blue}" stroke-width="1.2"/></pattern>
    </defs>
    ${set(270-dx,r1,-1)}${set(270+dx,r2,1)}
    <g class="shared" clip-path="url(#overlap)" fill="url(#stripe)">${circle(270+dx,r2)}</g>
    ${text(146,30,`${upper(a)} · ${fmt(h1)}`)}${text(394,30,`${upper(b)} · ${fmt(h2)}`)}
    ${text(146,181,fmt(h1-shared),21)}${text(394,181,fmt(h2-shared),21)}
    <rect x="239" y="151" width="62" height="47" fill="${blue}"/>
    ${text(270,171,fmt(shared),18,'white')}${text(270,188,'SHARED',11,'white')}
    ${text(270,337,`${fmt(joint)} bits together`,17)}`;
  $('compare').textContent=comparing?'Back to selected pair':'Compare with RAISE + SLATE';
  highlight('pairs',comparing?-1:duos.indexOf(chosen));
}
selectable('pairs',duos,words=>{
  const {h1,h2,joint}=pairScore(words);
  return `<td><button aria-label="Compare ${words.join(' and ')}">${upper(words[0])}</button></td><td>${upper(words[1])}</td>
    <td title="Gap: ${fmt(Math.abs(h1-h2),4)} bits">${fmt(h1,3)} / ${fmt(h2,3)}</td><td>${fmt(joint,3)}</td>`;
},choosePair);
function choosePair(pair) {
  chosen=pair;
  comparing=false;
  venn();
  resetRace();
}
$('compare').onclick=()=>{comparing=!comparing;venn()};
$('playPair').onclick=()=>comparing?load(rivals,'custom',true):loadPair(chosen,true);
venn();

// Both teams play the same sequence of secrets. Each batch reveals one round.
let raceGames, raceTimer, raceRound, visible=false, running=!machine.motion.matches;
let tally, queue, sprint=0;
function resetRace() {
  tally=[0,0,0];
  queue=answers.slice();
  sprint=0;
  nextRace();
}
function nextRace() {
  if(!queue.length) queue=answers.slice();
  const [secret]=queue.splice(Math.floor(Math.random()*queue.length),1);
  raceGames=[chosen,rivals].map(team=>simulate(team,secret));
  raceRound=0;
  tick();
}
function finishRound() {
  return raceGames.every(rows=>rows.at(-1).round<=raceRound);
}
function tick() {
  raceRound++;
  if(finishRound()){
    const [a,b]=raceGames.map(rows=>rows.at(-1).win?rows.at(-1).round:7);
    tally[a===b?1:a<b?0:2]++;
    if(sprint && --sprint===0) running=false;
  }
  renderRace();
}
function renderRace() {
  const total=tally.reduce((a,b)=>a+b);
  $('race').innerHTML=raceGames.map((game,i)=>{
    const current=game.filter(r=>r.round<=raceRound);
    const last=current.at(-1);
    const rows=current.map(r=>tiles(r.word,r.code).replace('tiles',!sprint&&r.round===raceRound?'tiles flip':'tiles'));
    const ghost='<span class="tiles ghost" aria-hidden="true">'+'<b></b>'.repeat(5)+'</span>';
    return `<div><strong>${(i?rivals:chosen).map(upper).join(' + ')}</strong>
      <div class="track">${rows.join('')}${ghost.repeat(Math.max(0,8-rows.length))}</div>
      <output>${last.win?`Solved in ${last.round}`:last.done?'Missed':`Round ${last.round} · ${last.pool.length} left`}</output></div>`;
  }).join('');
  $('score').innerHTML=`${tally[0]} wins &nbsp; / &nbsp; ${tally[1]} ties &nbsp; / &nbsp; ${tally[2]} wins
    <div class="tally">${tally.map(c=>`<i style="width:${total?100*c/total:0}%"></i>`).join('')}</div>`;
  raceSchedule();
}
function raceSchedule() {
  clearTimeout(raceTimer);
  $('racePlay').textContent=running?'Pause':'Play';
  $('fast').textContent=sprint?`${sprint} left`:'Run 100';
  $('fast').disabled=!!sprint;
  if(!visible||!running||document.hidden) return;
  raceTimer=setTimeout(()=>{
    if(finishRound()) nextRace();
    else tick();
  },sprint?38:finishRound()?2850:1550);
}
$('racePlay').onclick=()=>{running=!running;raceSchedule()};
$('reset').onclick=resetRace;
$('fast').onclick=()=>{
  running=true;
  sprint=100;
  raceSchedule();
};
resetRace();
new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  raceSchedule();
}).observe($('race'));
document.addEventListener('visibilitychange',raceSchedule);

// Single-word partitions
let activeSolo;
function inspectBucket(index) {
  const {list,n,code}=activeSolo.buckets[index];
  $('bucket').value=index;
  $('inspect').innerHTML=`${tiles(activeSolo.words[0],code)} <span>${n} left · ${fmt(bits(n))} bits</span>
    <small>${list.slice(0,7).map(upper).join(' · ')}${n>7?' …':''}</small>`;
  [...$('bars').querySelectorAll('rect')].forEach((bar,i)=>bar.setAttribute('fill',i===index?'#efa70d':blue));
}
function showSolo(word) {
  activeSolo=solo(word);
  const {buckets,exp_rem,joint_entropy}=activeSolo;
  $('single').value='';
  $('single').removeAttribute('aria-invalid');
  $('playSolo').disabled=false;
  $('words').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.textContent===upper(word)));
  $('singleStats').textContent=`${upper(word)} · ${fmt(joint_entropy,3)} bits · ${fmt(exp_rem)} avg left`;
  const width=456/buckets.length, scale=178/buckets[0].n;
  $('bars').innerHTML=`${text(154,32,`${upper(word)} / ${buckets.length} patterns`)}
    ${text(420,32,`Max ${buckets[0].n}`)}
    ${buckets.map(({n},i)=>{
      const h=Math.max(2,n*scale);
      return `<rect x="${42+i*width}" y="${236-h}" width="${width*.82}" height="${h}" style="animation-delay:${i*2}ms"/>`;
    }).join('')}`;
  $('bucket').max=buckets.length-1;
  inspectBucket(0);
  rank();
}
$('bucket').oninput=e=>inspectBucket(+e.target.value);
function pointerBucket(event) {
  const bounds=$('bars').getBoundingClientRect();
  const x=(event.clientX-bounds.left)*540/bounds.width;
  if(x>=42&&x<498) inspectBucket(Math.floor((x-42)/456*activeSolo.buckets.length));
}
$('bars').onpointermove=pointerBucket;
$('bars').onclick=pointerBucket;
$('words').querySelectorAll('button').forEach(b=>b.onclick=()=>showSolo(b.textContent.toLowerCase()));
$('single').oninput=e=>{
  const w=clean(e.target);
  if(valid.has(w)){
    showSolo(w);
    e.target.value=upper(w);
  }else{
    e.target.setAttribute('aria-invalid',w.length===5);
    $('singleStats').textContent=w.length===5?'Word not listed':'Enter five letters';
    $('playSolo').disabled=true;
  }
};
$('playSolo').onclick=()=>load(activeSolo.words,'custom',true);
function rank() {
  const key=$('sort').value;
  const rows=data.single_words.filter(w=>$('dictionary').value==='all'||w.is_answer)
    .sort((a,b)=>(key==='entropy'?-1:1)*(a[key]-b[key])).slice(0,12);
  selectable('ranking',rows,r=>`<td><button>${upper(r.word)}</button></td>
    <td>${fmt(r.entropy,3)}</td><td>${fmt(r.exp_rem)}</td><td>${fmt(r.avg_guesses,3)}</td>`,r=>showSolo(r.word));
  highlight('ranking',rows.findIndex(r=>r.word===activeSolo.words[0]));
}
$('dictionary').onchange=$('sort').onchange=rank;
showSolo('raise');

// Team scaling and conditional gains
let teamSize=3;
$('teamMode').innerHTML=[...$('preset').querySelectorAll(':scope > option:not(:disabled)')].map(o=>o.outerHTML).join('');
function scaling() {
  const mode=$('teamMode').value;
  const key=$('metric').value;
  const max={joint_entropy:bits(1),exp_rem:65,round2_guaranteed_pct:100}[key];
  const x=n=>76+97*(n-1),y=v=>266-212*v/max;
  const series=(mode,base)=>{
    const scores=[1,2,3,4,5].map(n=>strategy(n,mode)[key]);
    const color=base?'#73788b':blue;
    return `<path d="M${scores.map((v,i)=>`${x(i+1)} ${y(v)}`).join(' L')}" stroke="${color}"
      fill="none" stroke-width="${base?1.5:2.5}" stroke-dasharray="${base?'6 4':'700'}"/>`+
      scores.map((v,i)=>`<circle cx="${x(i+1)}" cy="${y(v)}" r="${teamSize===i+1?7:4}"
        data-size="${i+1}" stroke="${color}" stroke-width="2" fill="${teamSize===i+1?color:'white'}"><title>${fmt(v,3)}</title></circle>
        ${base?'':text(x(i+1),y(v)-15,fmt(v,2),14)}`).join('');
  };
  const baseline=mode==='naive_top_n'?'optimal_answers':'naive_top_n';
  $('legend').nextElementSibling.textContent=baseline==='optimal_answers'?'Answer words':'Top solo picks';
  $('curve').innerHTML=[1,2,3,4,5].map(n=>`<line x1="${x(n)}" x2="${x(n)}" y1="58" y2="266" stroke="#c8ceed" />${text(x(n),299,`N=${n}`)}`).join('')+
    series(baseline,true)+series(mode,false);
  $('curve').querySelectorAll('circle').forEach(el=>el.onclick=()=>chooseSize(+el.dataset.size));
  $('legend').textContent=$('teamMode').selectedOptions[0].text;
  const d=strategy(teamSize,mode);
  const gains=d.marginal_gains||[d.joint_entropy];
  $('gains').innerHTML=d.words.map((word,i)=>`<div class="gain">${upper(word)}
    <i style="width:${gains[i]/6*100}%;animation-delay:${i*80}ms"></i> +${fmt(gains[i])} b</div>`).join('');
  $('teamStats').textContent=`${fmt(d.joint_entropy,3)} bits · ${d.unique_solves.toLocaleString('en-US')} uniquely identified · ${fmt(d.exp_rem)} avg left`;
  const letters=d.words.join('');
  const tallest=Math.max(...data.letter_stats.flatMap(l=>l.pos));
  $('alphabet').innerHTML=data.letter_stats.map(({letter,pos,binary_entropy})=>{
    const count=letters.split(letter).length-1;
    return `<div class="${count>1?'repeat':count?'hit':''}" title="${upper(letter)} · ${count} used · ${fmt(binary_entropy,3)} presence bits">${upper(letter)}
      <span>${pos.map(v=>`<i style="height:${Math.ceil(18*v/tallest)}px"></i>`).join('')}</span></div>`;
  }).join('');
  const mi=d.pairwise_mi||[[d.joint_entropy]];
  $('matrix').innerHTML=`<table><thead><tr><th></th>${d.words.map(w=>`<th>${upper(w)}</th>`).join('')}</tr></thead>
    <tbody>${mi.map((row,i)=>`<tr><th>${upper(d.words[i])}</th>${row.map((v,j)=>`<td style="background:rgba(22,60,255,${i===j?0:v/12})">${fmt(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <small>Diagonal: solo bits. Elsewhere: shared bits.</small>`;
  $('playTeam').onclick=()=>load(d.words,mode,true);
}
function chooseSize(n) {
  teamSize=n;
  selectSize('size',n);
  scaling();
}
options('size',chooseSize);
$('teamMode').onchange=$('metric').onchange=scaling;
chooseSize(3);
