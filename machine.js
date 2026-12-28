const machine = (() => {
  const board = document.getElementById('board');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const blue = '#163cff';
  const repeat = (n, fn) => Array.from({length:n}, (_,i)=>fn(i)).join('');
  // Project the front and right faces of a rounded slab onto the drawing plane.
  const plane = 'matrix(.92 .41 -.72 .59 315 53)';
  const rect = (x,y,w,h,r,fill) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
  function slab(w,h,r,depth,top,side) {
    const down = depth / (.59 + .72*.41/.92);
    const right = down*.72/.92;
    const wall = `M0 ${h-r} l${right} ${down} q0 ${r} ${r} ${r} h${w-2*r}
      q${r} 0 ${r} -${r} v-${h-2*r} q0 -${r} -${r} -${r} l-${right} -${down} Z`;
    return `<path d="${wall}" fill="${side}"/>
      <path d="M${w-2} ${h-r/2} l${right} ${down}" fill="none"/>${rect(0,0,w,h,r,top)}`;
  }
  const glyphs = {
    W:[17,17,17,21,21,21,10], O:[14,17,17,17,17,17,14], R:[30,17,17,30,20,18,17],
    D:[30,17,17,17,17,17,30], L:[16,16,16,16,16,16,31], E:[31,16,16,30,16,16,31],
    A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30]
  };
  let offset=0, pixels='';
  for(const ch of 'WORDLE LAB') {
    if(ch===' ') {offset+=3;continue}
    glyphs[ch].forEach((row,y)=>{
      for(let x=0;x<5;x++) if(row & (16>>x)) pixels+=`M${offset+x} ${y}h1v1h-1z`;
    });
    offset+=6;
  }
  document.getElementById('logo').innerHTML = `<svg viewBox="0 0 62 7" aria-hidden="true" fill="currentColor" shape-rendering="crispEdges"><path d="${pixels}"/><path class="cursor" d="M57 6h5v1h-5z"/></svg>`;

  const palette = [
    ['#e1e6ff','#a8baff'], ['#ffde71','#eeb949'], ['#85edbc','#39cb99'], ['#fdfdff','#ccdaff']
  ];
  const position = (i) => `translate(${31+i%5*59} ${44+Math.floor(i/5)*58})`;
  const wire = 'M428 110 C485 63 510 96 554 57 S572 0 622 -14';
  document.getElementById('parts').innerHTML = `
    <defs>
      <pattern id="hatch" patternUnits="userSpaceOnUse" width="4" height="4">
        <path d="M0 4L4 0" stroke="${blue}" stroke-width="1.3"/>
      </pattern>
      ${palette.map(([top,side],i)=>`<g id="cap${i}">
        ${slab(51,50,6,11,top,side)}
        <path d="M5 43V9Q5 5 9 5H44" opacity=".38" fill="none"/>
        <path d="M8 46H42Q47 46 47 41V9" opacity=".5" fill="none"/>
      </g>`).join('')}
    </defs>`;
  const grid = `
    <g stroke="${blue}" stroke-width="1.25" stroke-linejoin="round" fill="none">
      <g class="layer base">
        <g transform="translate(0 40) ${plane}">
          ${rect(2,0,355,410,15,'url(#hatch)')}
        </g>
        <path d="${wire}" stroke-width="14"/><path d="${wire}" stroke="#d8e3ff" stroke-width="11"/>
        <path d="${wire}" stroke="white" stroke-width="5" transform="translate(0 -2)"/>
        <path d="${wire}" stroke-dasharray="1 6" stroke-width="10" opacity=".5"/>
        <g transform="translate(0 20) ${plane}">
          ${slab(355,410,14,12,'#e4ebff','url(#hatch)')}
          ${repeat(16,i=>`<path d="M${35+i*5} 411l8 10"/>`)}
        </g>
      </g>
      <g class="layer deck">
        <g transform="${plane}">
          ${slab(355,410,14,19,'#ecf1ff','#c3d1ff')}
          ${rect(6,6,343,398,10,'#f7faff')}
          ${rect(22,36,311,361,8,'#b8cbff')}
          ${rect(25,39,305,355,6,'url(#hatch)')}
          ${repeat(30,i=>`<g transform="${position(i)}">${rect(6,6,39,38,5,'#f9fbff')}${rect(17,17,17,16,2,'#acbeff')}</g>`)}
          ${repeat(4,i=>`<g transform="translate(${i%2?342:13} ${i<2?17:392})"><circle r="4" fill="#e3eaff"/><path d="M-2 2L2 -2"/></g>`)}
          ${rect(24,11,102,19,3,blue)}
          <text class="lcd" x="75" y="25" font-size="13" fill="#fff" stroke="none" text-anchor="middle" letter-spacing="2"></text>
          ${repeat(6,i=>`<circle class="led" cx="${143+i*13}" cy="21" r="3.6"/>`)}
          ${repeat(14,i=>rect(264+5*i,14,1.6,13,1,blue))}
          ${repeat(6,i=>`<text x="13" y="${78+i*58}" font-size="12" stroke="none" fill="${blue}" text-anchor="middle">${i+1}</text>`)}
          ${repeat(12,i=>`<path d="M${236+i*6} 413l7 9" stroke-width="2.4"/>`)}
          <path d="M363 366v-54l6 8v54z" fill="white"/>
          ${repeat(8,i=>`<path d="M365 ${321+i*6}l2 3"/>`)}
          <path d="M20 415H215m89 0h35" stroke-width=".8"/>
        </g>
      </g>
      <g class="pins" stroke-dasharray="3 4" stroke-width="1">
        ${repeat(4,i=>`<path d="M${[315,641,20,346][i]} ${[53,199,295,441][i]-42}v90"/>`)}
      </g>
      <g class="layer keys"><g transform="translate(0 -11) ${plane}">
        ${repeat(30,i=>`<g transform="${position(i)}"><g class="press"><use href="#cap3"/><text x="26" y="36" font-size="34" font-weight="bold" fill="#1534d2" text-anchor="middle" stroke="none"></text></g></g>`)}
      </g></g>
    </g>`;
  function createBoards(words) {
    board.dataset.count=words.length;
    board.innerHTML=words.map((word,i)=>`<figure class="player">
      <figcaption>Player ${i+1} · <b>${word.toUpperCase()}</b></figcaption>
      <svg viewBox="0 0 660 500" role="img">${grid}</svg>
      <small></small>
    </figure>`).join('');
  }
  const context = window.AudioContext && new AudioContext();
  const sound = document.querySelector('#sound');
  function click() {
    if (!context || sound.ariaPressed !== 'true') return;
    const osc=context.createOscillator(), gain=context.createGain(), t=context.currentTime;
    osc.type='triangle';
    osc.frequency.setValueAtTime(740,t);
    osc.frequency.exponentialRampToValueAtTime(118,t+.045);
    gain.gain.setValueAtTime(.15,t);
    gain.gain.exponentialRampToValueAtTime(.001,t+.06);
    osc.connect(gain).connect(context.destination);
    osc.start();osc.stop(t+.07);
  }
  sound.onclick = () => {
    context?.resume();
    sound.ariaPressed = sound.ariaPressed!=='true';
    sound.innerHTML = icon(sound.ariaPressed==='true'?'sound':'mute') + (sound.ariaPressed==='true'?'Sound on':'Sound off');
    click();
  };
  const explode = document.getElementById('explode');
  explode.onclick = () => {
    const open = board.classList.toggle('exploded');
    explode.ariaPressed=open;
    explode.textContent=open?'Assemble':'Explode view';
    click();
  };
  let timers=[];
  function paint(rounds,animate,interval) {
    timers.forEach(clearTimeout);timers=[];
    const columns=Array.from({length:5},()=>[]);
    [...board.children].forEach((player,p)=>{
      const seen=rounds.map(r=>r.guesses[p]);
      const current=seen.at(-1);
      player.querySelector('svg').setAttribute('aria-label',`Player ${p+1}. `+seen.map((r,i)=>
        `Round ${i+1}, ${r.word}, ${decode(r.code).map(n=>['absent','misplaced','correct'][n]).join(', ')}`
      ).join('. '));
      player.querySelector('small').textContent=`${current.soloLeft} left solo`;
      player.querySelector('.lcd').textContent=`ROUND 0${seen.length}`;
      player.querySelectorAll('.led').forEach((lamp,i)=>lamp.setAttribute('fill',i<seen.length?blue:'#fff'));
      player.querySelectorAll('.press').forEach((key,i)=>{
        key.getAnimations().forEach(a=>a.cancel());
        const row=seen[Math.floor(i/5)], col=i%5;
        const cap=key.firstElementChild;
        const state=row?decode(row.code)[col]:3;
        key.lastElementChild.textContent=row?row.word[col].toUpperCase():'';
        if(animate && row===current && !motion.matches){
          cap.setAttribute('href','#cap3');
          columns[col].push(()=>{
            cap.setAttribute('href',`#cap${state}`);
            key.animate([{transform:'translate(0,0)'},{transform:'translate(8px,10px)'},{transform:'translate(0,0)'}],{duration:interval*1.9,easing:'ease-out'});
          });
        }else cap.setAttribute('href',`#cap${state}`);
      });
    });
    columns.forEach((keys,col)=>{
      if(keys.length) timers.push(setTimeout(()=>{
        keys.forEach(reveal=>reveal());
        click();
      },col*interval));
    });
  }
  return {createBoards, paint, motion};
})();
