const answers = window.WORDLE_ANSWERS;
const answerSet = new Set(answers);
const valid = new Set([...answers, ...window.WORDLE_ALLOWED_ONLY]);
const data = window.WORDLE_DATA;
const bits = n => Math.log2(answers.length / n);

function pattern(guess, answer) {
  const rest = [];
  let code = 0;
  for (let i=0; i<5; i++) {
    if (guess[i]===answer[i]) code += 2*3**i;
    else rest.push(answer[i]);
  }
  for (let i=0; i<5; i++) {
    if (guess[i]===answer[i]) continue;
    const index = rest.indexOf(guess[i]);
    if (index===-1) continue;
    code += 3**i;
    rest.splice(index,1);
  }
  return code;
}

function decode(code) {
  return [1,3,9,27,81].map(power=>Math.floor(code/power)%3);
}

function partition(words, pool=answers) {
  const groups=new Map();
  for (const answer of pool) {
    let key=0;
    for (const word of words) key=key*243+pattern(word,answer);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(answer);
  }
  return [...groups].map(([code,list])=>({code,list,n:list.length})).sort((a,b)=>b.n-a.n);
}

function evaluate(words) {
  const buckets=partition(words);
  let joint=0, left=0, covered=0, unique=0;
  for (const {n} of buckets) {
    joint+=bits(n)*n;
    left+=n*n;
    if (n<=words.length) covered+=n;
    if (n===1) unique++;
  }
  return {words,buckets,joint_entropy:joint/answers.length,exp_rem:left/answers.length,
    round2_guaranteed_pct:100*covered/answers.length,unique_solves:unique};
}

// Pick the next batch using only the previous round's pool, never the secret.
function planRound(pool,n) {
  if (pool.length<=n) return pool.slice();
  const picks=[];
  let groups=[pool];
  for (let i=0;i<n;i++) {
    let bestCost=Infinity, winner, next;
    for (const guess of pool) {
      if (picks.includes(guess)) continue;
      const split=groups.flatMap(group=>group.length===1?[group]:partition([guess],group).map(b=>b.list));
      const cost=split.reduce((total,group)=>total+group.length*Math.log2(group.length),0);
      if (cost<bestCost) {
        bestCost=cost;
        winner=guess;
        next=split;
      }
      if (!cost) break;
    }
    picks.push(winner);
    groups=next;
  }
  return picks;
}

function simulate(words,secret) {
  const rounds=[];
  let pool=answers;
  const individual=words.map(()=>answers);
  for(let round=1;round<=6;round++){
    const plan=round===1?words:planRound(pool,words.length);
    // When fewer candidates than players remain, every board still takes a turn.
    const guesses=words.map((_,i)=>{
      const word=plan[i%plan.length];
      const code=pattern(word,secret);
      individual[i]=individual[i].filter(a=>pattern(word,a)===code);
      return {word,code,soloLeft:individual[i].length};
    });
    pool=pool.filter(a=>guesses.every(({word,code})=>pattern(word,a)===code));
    const win=plan.includes(secret);
    rounds.push({round,guesses,pool,win,done:win||round===6});
    if(win) break;
  }
  return rounds;
}

// Answers with identical feedback share a plan. Visit each branch only once.
function solveRounds(words) {
  const rounds=new Map();
  function visit(pool,guesses,round) {
    for(const {list} of partition(guesses,pool)) {
      if(guesses.includes(list[0])) {
        rounds.set(list[0],round);
      } else if(round===6) {
        for(const answer of list) rounds.set(answer,7);
      } else {
        visit(list,planRound(list,words.length),round+1);
      }
    }
  }
  visit(answers,words,1);
  return rounds;
}
