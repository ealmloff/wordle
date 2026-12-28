const $ = id=>document.getElementById(id);
const upper = word=>word.toUpperCase();
const fmt = (n,d=2)=>n.toFixed(d);
const names=['','one','two','three','four','five'];
const blue='#163cff';
// Each suffix adds the answer with the highest conditional entropy (sim.cpp: eval_add_word).
const lineups=[
  'other snail pudgy climb frown',
  'coast liner dumpy weigh fable',
  'curse talon wimpy debug shaft',
  'snail truce dopey might elbow',
  'spire talon duchy gumbo fever',
  'clone tapir dusky might brawl',
  'carol suite nymph debug fewer',
  'cairn slope thumb godly fever',
  'coral heist pudgy women fable',
  'scone tapir dimly bough fever'
].map(s=>s.split(' '));
const duos=lineups.map(team=>team.slice(0,2));
let chosen=duos[0], comparing=false;
const pairTeams=new Map();
function pairTeam(n) {
  const words=lineups[duos.indexOf(chosen)].slice(0,n);
  const key=words.join(' ');
  if(!pairTeams.has(key)){
    const {buckets,...score}=evaluate(words);
    const previous=n>1?pairTeam(n-1):null;
    score.marginal_gains=[...(previous?.marginal_gains||[]),score.joint_entropy-(previous?.joint_entropy||0)];
    pairTeams.set(key,score);
  }
  return pairTeams.get(key);
}
const soloScores=new Map();
function solo(word) {
  if (!soloScores.has(word)) soloScores.set(word,evaluate([word]));
  return soloScores.get(word);
}
function strategy(n,key) {
  if(key==='pair') return pairTeam(n);
  if(n>1) return data.multiplayer[n-2][key];
  return solo(key==='optimal_answers'?'raise':'soare');
}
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
let openers, target=answers[Math.floor(Math.random()*answers.length)], report, game, index, timer, speed=4;
let playing=!machine.motion.matches, loop=true, ready=true, boardVisible=true;
function drawPool() {
  const steps=[{pool:answers},...game];
  const y=steps.map(({pool})=>30+76*bits(pool.length)/bits(1));
  const points=y.map((v,i)=>`${i+.5},${v}`).join(' ');
  $('pool').style.minWidth=`${steps.length*44}px`;
  $('pool').innerHTML=`<svg viewBox="0 0 ${steps.length} 140" preserveAspectRatio="none" aria-hidden="true">
    <polygon points=".5,106 ${points}" fill="#163cff12"/>
    <polyline points="${points}" stroke="${blue}" stroke-width="2" vector-effect="non-scaling-stroke" fill="none"/>
    </svg>`+steps.map(({pool},i)=>{
      const tag=i?'button':'span';
      return `<${tag} style="--y:${y[i]}px"><b>${pool.length.toLocaleString('en-US')}</b>${i?'R'+i:'START'}</${tag}>`;
    }).join('');
  $('pool').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
    playing=false;
    display(i,false);
  });
}
function renderControls() {
  const row=game[index];
  $('play').innerHTML=playing?icon('pause')+'Pause':icon('play')+'Play';
  $('back').disabled=!ready||index===0;
  $('step').disabled=!ready||row.done;
  $('pool').querySelectorAll('button').forEach((b,i)=>{
    b.disabled=!ready;
    b.setAttribute('aria-pressed',i===index);
  });
  const status=row.win?'Solved':row.done?'Missed':playing?'Live':'Paused';
  $('live').textContent=ready?`${status} · Round 0${row.round}`:'Editing';
}
function schedule() {
  clearTimeout(timer);
  renderControls();
  if (!playing||!ready||document.hidden||!boardVisible) return;
  timer=game[index].done
    ? setTimeout(randomGame,3600/speed)
    : setTimeout(()=>display(index+1,true),1800/speed);
}
function display(next,animate) {
  index=next;
  const row=game[index], prior=game[index-1]?.pool||answers;
  const pool=row.pool;
  if(row.done&&(!loop||machine.motion.matches)) playing=false;
  machine.paint(game.slice(0,index+1),animate,115/speed);
  $('shared').textContent=openers.length===1?`${pool.length} left`:`${pool.length} left together`;
  const point=$('pool').querySelectorAll('button')[index], view=$('pool').parentElement;
  view.scrollLeft=point.offsetLeft+(point.offsetWidth-view.clientWidth)/2;
  const found=pool.slice(0,7).map(upper).join(' · ');
  $('survivors').textContent=row.done?
    `${row.win?'Solved':'Missed'} in ${row.round} round${row.round===1?'':'s'} · ${upper(target)}`:
    `R${row.round}  +${fmt(Math.log2(prior.length/pool.length))} bits  /  ${found}${pool.length>7?' …':''}`;
  $('history').innerHTML=game.slice(0,index+1).map(r=>
    `<div>R${r.round} · ${r.pool.length} left${r.guesses.map((g,i)=>`<div>P${i+1} ${tiles(g.word,g.code)}</div>`).join('')}</div>`
  ).join('');
  schedule();
}
function start(secret,{play=playing,repeat=loop}={}) {
  target=secret;
  loop=repeat;
  game=simulate(openers,target);
  drawPool();
  playing=play&&!machine.motion.matches;
  display(0,playing);
}
function randomGame() {
  const offset=1+Math.floor(Math.random()*(answers.length-1));
  start(answers[(answers.indexOf(target)+offset)%answers.length],{repeat:true});
}
function editTeam(play=playing) {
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
  machine.createBoards(words);
  report=evaluate(words);
  const joint=report.joint_entropy;
  $('stats').textContent=`${fmt(joint)} bits ${words.length>1?`together · ${fmt(sum-joint)} shared · `:'· '}${fmt(report.exp_rem)} avg left`;
  start(target,{play});
}
function load(words,mode='custom',jump=false) {
  if(jump) $('s5').scrollIntoView({block:'start'});
  $('number').textContent=names[words.length];
  document.querySelector('.intro p').textContent=words.length===1?
    'One secret word. Watch each guess narrow the field.':
    'One secret word. Everyone guesses at once, then shares the clues.';
  selectSize('players',words.length);
  $('pairPresets').hidden=words.length!==2;
  $('pairPresets').disabled=words.length!==2;
  $('fromPair').hidden=words.length===2;
  $('preset').value=mode==='pair'&&words.length===2?words.join(' '):mode;
  $('inputs').innerHTML=words.map((word,i)=>`<label class="slot">
    <small>Player ${i+1}</small>
    <input aria-label="Player ${i+1} opener" maxlength="5" spellcheck="false" autocomplete="off" value="${upper(word)}"><small></small></label>`).join('');
  $('inputs').querySelectorAll('input').forEach(input=>{
    input.onfocus=()=>input.select();
    input.oninput=()=>{$('preset').value='custom';editTeam()};
  });
  editTeam(jump||playing);
}
function loadPair(pair,jump=false) {
  load(pair,pair.join(' '),jump);
}
options('players',n=>load(pairTeam(n).words,'pair'));
$('preset').onchange=({target:{value}})=>{
  const pair=duos.find(words=>words.join(' ')===value);
  if(pair) choosePair(pair);
  else load(strategy($('inputs').childElementCount,value).words,value);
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
$('speed').textContent=speed+'×';
$('speed').onclick=()=>{
  speed=speed===8 ? 0.5 : speed*2;
  $('speed').textContent=speed+'×';
  schedule();
};
$('new').onclick=randomGame;
$('set').onclick=()=>{
  const secret=clean($('secret'));
  if(!answerSet.has(secret)) $('error').textContent='Choose a word from the original answer list.';
  else {
    $('secret').value='';
    $('error').textContent='';
    start(secret,{play:true,repeat:false});
  }
};
$('secret').onkeydown=e=>{if(e.key==='Enter') $('set').click()};
$('worst').onclick=()=>{
  $('error').textContent='';
  start(report.buckets[0].list[0],{play:false,repeat:false});
};
machine.motion.addEventListener('change',()=>{
  if(machine.motion.matches) {
    playing=false;
    schedule();
  }
});
document.addEventListener('visibilitychange',schedule);
new IntersectionObserver(([entry])=>{
  boardVisible=entry.isIntersecting;
  schedule();
}).observe($('board'));

// Shared information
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
  const set=(x,r)=>`<g stroke="${blue}" stroke-width="1.4" fill="#d5ddff" fill-opacity=".52">${circle(x,r)}</g>`;
  $('venn').innerHTML=`
    <defs><clipPath id="overlap">${circle(270-dx,r1)}</clipPath>
      <pattern id="stripe" patternUnits="userSpaceOnUse" width="5" height="5"><path d="M0 5L5 0" stroke="${blue}" stroke-width="1.2"/></pattern>
    </defs>
    ${set(270-dx,r1)}${set(270+dx,r2)}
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
  const detail=`${fmt(h1,3)} / ${fmt(h2,3)} bits · gap ${fmt(Math.abs(h1-h2),4)}`;
  return `<td><button aria-label="Compare ${words.join(' and ')}">${upper(words[0])}</button></td><td>${upper(words[1])}</td>
    <td title="${detail}"><div class="balance" role="img" aria-label="${detail}" style="--a:${(h1-5)*200}%;--b:${(h2-5)*200}%"><i></i></div></td>
    <td>${fmt(joint,3)}</td>`;
},choosePair);
function choosePair(pair) {
  chosen=pair;
  comparing=false;
  loadPair(pair);
  venn();
  resetRace();
  chosen.forEach((word,i)=>$('words').children[i].textContent=upper(word));
  soloComparison();
  showSolo(chosen[0]);
  $('teamMode').value='pair';
  chooseSize(2);
}
$('compare').onclick=()=>{comparing=!comparing;venn()};
$('playPair').onclick=()=>comparing?load(rivals,'custom',true):loadPair(chosen,true);

// Compare both strategies on the same answers, then inspect a specific outcome.
const roundCache=new Map();
let examples, exampleIndex;
function resetRace() {
  const teams=[chosen,rivals];
  const labels=teams.map(team=>team.map(upper).join(' + '));
  const rounds=teams.map(team=>{
    if(!roundCache.has(team)) roundCache.set(team,solveRounds(team));
    return roundCache.get(team);
  });
  const outcomes=[[],[],[]];
  const counts=Array.from({length:7},()=>[0,0]);
  for(const answer of answers) {
    const [a,b]=rounds.map(values=>values.get(answer));
    counts[a-1][0]++;
    counts[b-1][1]++;
    outcomes[1+Math.sign(a-b)].push(answer);
  }
  if(!counts[6].some(Boolean)) counts.pop();
  const peak=Math.max(...counts.flat());
  $('teams').innerHTML=labels.map(name=>`<span>${name}</span>`).join('');
  $('rounds').innerHTML=counts.map((row,i)=>`<div>
    <b>${i===6?'Miss':`R${i+1}`}</b>
    ${row.map((n,j)=>`<i aria-label="${labels[j]}: ${n}" style="width:${100*n/peak}%"></i>
      <span>${n.toLocaleString('en-US')}</span>`).join('')}
    </div>`).join('');
  const names=[labels[0],'Ties',labels[1]];
  $('score').innerHTML=`<div class="tally">${outcomes.map(list=>`<i style="width:${100*list.length/answers.length}%"></i>`).join('')}</div>`+
    outcomes.map((list,i)=>`<button aria-pressed="false" ${list.length?'':'disabled'}>${names[i]}
      <strong>${fmt(list.length*100/answers.length,1)}%</strong>${list.length.toLocaleString('en-US')} ${i===1?'ties':'wins'}</button>`).join('');
  const filters=$('score').querySelectorAll('button');
  filters.forEach((button,i)=>button.onclick=()=>{
    examples=examples===outcomes[i]?answers:outcomes[i];
    filters.forEach((b,j)=>b.setAttribute('aria-pressed',examples===outcomes[j]));
    showExample(0);
  });
  examples=answers;
  showExample(answers.indexOf(target));
}
function showExample(i) {
  exampleIndex=(i+examples.length)%examples.length;
  const secret=examples[exampleIndex];
  $('example').textContent=upper(secret);
  $('race').innerHTML=[chosen,rivals].map(team=>{
    const game=simulate(team,secret), last=game.at(-1);
    return `<div><strong>${team.map(upper).join(' + ')}</strong>
      <div class="track">${game.flatMap(r=>r.guesses.map(g=>tiles(g.word,g.code))).join('')}</div>
      <output>${last.win?`${last.round} round${last.round===1?'':'s'}`:'Missed'}</output></div>`;
  }).join('');
}
$('prevGame').onclick=()=>showExample(exampleIndex-1);
$('nextGame').onclick=()=>showExample(exampleIndex+1);

// Single-word partitions
// Solve counts by guess number from sim.cpp: simulate_single_full_game.
const soloCounts={
  cairn:[1,64,1131,1066,51,2], carol:[1,61,1134,1054,65,0],
  clone:[1,62,1133,1077,42,0], coast:[1,50,1155,1051,58,0],
  coral:[1,69,1105,1074,66,0], curse:[1,69,1109,1072,62,2],
  heist:[1,63,1089,1080,81,1], liner:[1,68,1061,1119,65,1],
  other:[1,51,959,1221,83,0], scone:[1,62,1101,1084,67,0],
  slope:[1,65,1095,1092,62,0], snail:[1,67,1118,1046,83,0],
  spire:[1,71,1082,1091,70,0], suite:[1,68,1092,1068,85,1],
  talon:[1,63,1116,1082,53,0], tapir:[1,71,1065,1127,51,0],
  truce:[1,78,1134,1041,60,1]
};
function soloComparison() {
  const scores=chosen.map(word=>{
    const {joint_entropy:entropy,exp_rem}=solo(word);
    const avg_guesses=soloCounts[word].reduce((sum,n,i)=>sum+n*(i+1),0)/answers.length;
    return {word,entropy,exp_rem,avg_guesses};
  });
  soloTable('pairSolo',scores);
  $('soloKey').innerHTML=scores.map(s=>`<span>${upper(s.word)} · ${fmt(s.avg_guesses)} avg</span>`).join('');
  $('soloHistogram').innerHTML=[0,25,50].map(p=>`<small style="bottom:${100*p/60}%">${p}%</small>`).join('')+
    soloCounts[chosen[0]].map((_,i)=>{
    const bars=chosen.map(word=>{
      const n=soloCounts[word][i];
      const label=`${upper(word)} in ${i+1}: ${n} (${fmt(100*n/answers.length,2)}%)`;
      return `<i role="img" title="${label}" aria-label="${label}" style="height:${100*n/answers.length/.6}%"></i>`;
    }).join('');
    return `<div>${bars}<span>${i+1}</span></div>`;
  }).join('');
}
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
      return `<rect x="${42+i*width}" y="${236-h}" width="${width*.82}" height="${h}"/>`;
    }).join('')}`;
  $('bucket').max=buckets.length-1;
  inspectBucket(0);
  highlight('pairSolo',chosen.indexOf(word));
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
function soloTable(id,rows) {
  selectable(id,rows,r=>`<td><button>${upper(r.word)}</button></td>
    <td>${fmt(r.entropy,3)}</td><td>${fmt(r.exp_rem)}</td><td>${fmt(r.avg_guesses,3)}</td>`,r=>showSolo(r.word));
}
function rank() {
  const key=$('sort').value;
  const rows=data.single_words.filter(w=>$('dictionary').value==='all'||w.is_answer)
    .sort((a,b)=>(key==='entropy'?-1:1)*(a[key]-b[key])).slice(0,12);
  soloTable('ranking',rows);
  highlight('ranking',rows.findIndex(r=>r.word===activeSolo.words[0]));
}
$('dictionary').onchange=$('sort').onchange=rank;

// Team scaling and conditional gains
let teamSize;
for (const option of $('preset').querySelectorAll(':scope > option:not(:disabled)')) {
  $('teamMode').append(new Option(option.text,option.value));
}
function scaling() {
  const mode=$('teamMode').value;
  const key=$('metric').value;
  const max={joint_entropy:bits(1),exp_rem:Math.max(65,strategy(1,mode).exp_rem),round2_guaranteed_pct:100}[key];
  const x=n=>76+97*(n-1),y=v=>266-212*v/max;
  const baseline=mode==='naive_top_n'?'optimal_answers':'naive_top_n';
  const labelY=(n,v)=>{
    const gap=y(v)-y(strategy(n,baseline)[key]);
    return y(v)-15-(gap>0&&gap<28?gap:0);
  };
  const series=(mode,base)=>{
    const scores=[1,2,3,4,5].map(n=>strategy(n,mode)[key]);
    const color=base?'#73788b':blue;
    return `<path d="M${scores.map((v,i)=>`${x(i+1)} ${y(v)}`).join(' L')}" stroke="${color}"
      fill="none" stroke-width="${base?1.5:2.5}" stroke-dasharray="${base?'6 4':'700'}"/>`+
      scores.map((v,i)=>`<circle cx="${x(i+1)}" cy="${y(v)}" r="${teamSize===i+1?7:4}"
        data-size="${i+1}" stroke="${color}" stroke-width="2" fill="${teamSize===i+1?color:'white'}"><title>${fmt(v,3)}</title></circle>
        ${base?'':text(x(i+1),labelY(i+1,v),fmt(v,2),14)}`).join('');
  };
  $('legend').nextElementSibling.textContent=baseline==='optimal_answers'?'Answer words':'Top solo picks';
  $('curve').innerHTML=[1,2,3,4,5].map(n=>`<line x1="${x(n)}" x2="${x(n)}" y1="58" y2="266" stroke="#c8ceed" />${text(x(n),299,`N=${n}`)}`).join('')+
    series(baseline,true)+series(mode,false);
  $('curve').querySelectorAll('circle').forEach(el=>el.onclick=()=>chooseSize(+el.dataset.size));
  $('legend').textContent=mode==='pair'?chosen.map(upper).join(' + '):$('teamMode').selectedOptions[0].text;
  const d=strategy(teamSize,mode);
  const gains=d.marginal_gains||[d.joint_entropy];
  $('gains').innerHTML=d.words.map((word,i)=>`<div class="gain">${upper(word)}
    <i style="width:${gains[i]/6*100}%"></i> +${fmt(gains[i])} b</div>`).join('');
  $('teamStats').textContent=`${fmt(d.joint_entropy,3)} bits · ${d.unique_solves.toLocaleString('en-US')} uniquely identified · ${fmt(d.exp_rem)} avg left`;
  const letters=d.words.join('');
  const tallest=Math.max(...data.letter_stats.flatMap(l=>l.pos));
  $('alphabet').innerHTML=data.letter_stats.map(({letter,pos,binary_entropy})=>{
    const count=letters.split(letter).length-1;
    return `<div class="${count>1?'repeat':count?'hit':''}" title="${upper(letter)} · ${count} used · ${fmt(binary_entropy,3)} presence bits">${upper(letter)}
      <span>${pos.map(v=>`<i style="height:${Math.ceil(18*v/tallest)}px"></i>`).join('')}</span></div>`;
  }).join('');
  if(!d.pairwise_mi) d.pairwise_mi=d.words.map(a=>d.words.map(b=>a===b?solo(a).joint_entropy:pairScore([a,b]).shared));
  const mi=d.pairwise_mi;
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
choosePair(chosen);
