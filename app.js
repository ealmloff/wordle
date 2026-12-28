(() => {
  const DATA = window.WORDLE_DATA;
  const ANSWERS = window.WORDLE_ANSWERS;
  const ALLOWED_ONLY = window.WORDLE_ALLOWED_ONLY || [];
  const ANSWERS_SET = new Set(ANSWERS);
  const VALID_SET = new Set([...ANSWERS, ...ALLOWED_ONLY]);
  const NUM_ANS = ANSWERS.length;
  const MAX_H = Math.log2(NUM_ANS); // 11.176798...

  function wordStatus(w) {
    const s = w.toLowerCase();
    if (s.length !== 5) return { ok: false, cls: "invalid", label: "5 LETTERS" };
    if (ANSWERS_SET.has(s)) return { ok: true, cls: "ans", label: "VALID ANSWER" };
    if (VALID_SET.has(s)) return { ok: true, cls: "guess", label: "VALID GUESS" };
    return { ok: false, cls: "invalid", label: "NOT IN WORDLE" };
  }

  // --- Core Exact Wordle Information Theory Engine (in-browser) ---
  function getPattern(guess, target) {
    const res = [0, 0, 0, 0, 0];
    const rem = new Uint8Array(26);
    for (let i = 0; i < 5; i++) {
      if (guess.charCodeAt(i) === target.charCodeAt(i)) {
        res[i] = 2;
      } else {
        rem[target.charCodeAt(i) - 97]++;
      }
    }
    for (let i = 0; i < 5; i++) {
      if (res[i] === 0) {
        const c = guess.charCodeAt(i) - 97;
        if (rem[c] > 0) {
          res[i] = 1;
          rem[c]--;
        }
      }
    }
    return res[0] + res[1] * 3 + res[2] * 9 + res[3] * 27 + res[4] * 81;
  }

  function decodePattern(code) {
    const res = [0, 0, 0, 0, 0];
    let x = code;
    for (let i = 0; i < 5; i++) {
      res[i] = x % 3;
      x = Math.floor(x / 3);
    }
    return res;
  }

  function renderTilesHTML(word, patternArr, small = false) {
    const cls = small ? "tile sm" : "tile";
    let html = '<span class="tile-row">';
    for (let i = 0; i < 5; i++) {
      const g = patternArr ? `g${patternArr[i]}` : "blank";
      html += `<span class="${cls} ${g}">${(word[i] || "").toUpperCase()}</span>`;
    }
    html += "</span>";
    return html;
  }

  function evalSingleWord(word) {
    const w = word.toLowerCase();
    const buckets = new Map();
    for (let i = 0; i < NUM_ANS; i++) {
      const p = getPattern(w, ANSWERS[i]);
      let list = buckets.get(p);
      if (!list) {
        list = [];
        buckets.set(p, list);
      }
      list.push(ANSWERS[i]);
    }
    let H = 0, sq = 0, maxB = 0, uniq = 0;
    const arr = [];
    for (const [pat, list] of buckets.entries()) {
      const c = list.length;
      const pr = c / NUM_ANS;
      H -= pr * Math.log2(pr);
      sq += c * c;
      if (c > maxB) maxB = c;
      if (c === 1) uniq++;
      arr.push({ pat, count: c, prob: pr, bits: -Math.log2(pr), examples: list.slice(0, 8) });
    }
    arr.sort((a, b) => b.count - a.count);
    return {
      word: w,
      entropy: H,
      exp_rem: sq / NUM_ANS,
      max_bucket: maxB,
      num_buckets: arr.length,
      unique_solves: uniq,
      buckets: arr
    };
  }

  function evalWordSet(words) {
    const clean = words.map(w => w.toLowerCase().trim()).filter(w => /^[a-z]{5}$/.test(w));
    const N = clean.length;
    if (N === 0) return null;

    // Individual entropies
    const indivH = clean.map(w => evalSingleWord(w).entropy);
    const sumH = indivH.reduce((a, b) => a + b, 0);

    // Joint partition
    const buckets = new Map();
    for (let i = 0; i < NUM_ANS; i++) {
      const ans = ANSWERS[i];
      let key = "";
      for (let k = 0; k < N; k++) {
        key += (k ? "," : "") + getPattern(clean[k], ans);
      }
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(ans);
    }

    let H = 0, sq = 0, maxB = 0, uniq = 0, r2Guar = 0;
    let worstList = [];
    for (const list of buckets.values()) {
      const c = list.length;
      const pr = c / NUM_ANS;
      H -= pr * Math.log2(pr);
      sq += c * c;
      if (c > maxB) {
        maxB = c;
        worstList = list;
      }
      if (c === 1) uniq++;
      if (c <= N) r2Guar += c;
    }

    // Unique letters
    const letterCounts = {};
    for (const w of clean) {
      for (const ch of w) letterCounts[ch] = (letterCounts[ch] || 0) + 1;
    }
    const uniqueLetters = Object.keys(letterCounts).length;
    const overlap = 5 * N - uniqueLetters;

    return {
      words: clean,
      N,
      joint_entropy: H,
      sum_entropy: sumH,
      redundancy: Math.max(0, sumH - H),
      exp_rem: sq / NUM_ANS,
      max_bucket: maxB,
      num_buckets: buckets.size,
      unique_solves: uniq,
      unique_solve_pct: (100 * uniq) / NUM_ANS,
      round2_guaranteed: r2Guar,
      round2_guaranteed_pct: (100 * r2Guar) / NUM_ANS,
      unique_letters: uniqueLetters,
      letter_overlap: overlap,
      worst_bucket_examples: worstList.slice(0, 12)
    };
  }

  // Lookup benchmark single-word stats
  const singleMap = new Map(DATA.single_words.map(d => [d.word, d]));

  // =========================================================================
  // FIG 01: 243-Pattern Shannon Partition Visualizer + Table 01
  // =========================================================================
  let fig1Word = "raise";

  function renderFig1(word) {
    if (!/^[a-z]{5}$/i.test(word)) return;
    fig1Word = word.toLowerCase();

    // Update preset chips
    document.querySelectorAll("#fig1-presets .chip").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.word === fig1Word);
    });

    const stats = evalSingleWord(fig1Word);
    const bench = singleMap.get(fig1Word);
    const pctCeiling = (100 * stats.entropy) / MAX_H;

    document.getElementById("fig1-kpis").innerHTML = `
      <div class="kpi-box">
        <div class="kpi-label">Shannon Entropy</div>
        <div class="kpi-num accent">${stats.entropy.toFixed(4)} b</div>
        <div class="kpi-hint">${pctCeiling.toFixed(1)}% of 11.18b ceiling</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Expected Pool E[|S|]</div>
        <div class="kpi-num">${stats.exp_rem.toFixed(2)}</div>
        <div class="kpi-hint">avg words left after T1</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Worst-Case Bucket</div>
        <div class="kpi-num">${stats.max_bucket}</div>
        <div class="kpi-hint">${((100 * stats.max_bucket) / NUM_ANS).toFixed(1)}% of answers</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Active Patterns</div>
        <div class="kpi-num">${stats.num_buckets} / 243</div>
        <div class="kpi-hint">${stats.unique_solves} instant-unique</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Full-Game Avg</div>
        <div class="kpi-num green">${bench ? bench.avg_guesses.toFixed(4) : "—"}</div>
        <div class="kpi-hint">${bench ? (bench.is_answer ? "valid answer" : "non-answer guess") : "custom word"}</div>
      </div>
    `;

    // Render SVG bar chart of sorted buckets
    const svg = document.getElementById("fig1-svg");
    const W = 920, H = 230, padL = 44, padR = 16, padT = 18, padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxY = Math.max(250, stats.max_bucket);
    const nBars = stats.buckets.length;
    const barW = Math.max(2, plotW / nBars);

    let out = "";
    // Horizontal grid lines
    for (const tick of [0, 50, 100, 150, 200, 250]) {
      if (tick > maxY) continue;
      const y = padT + plotH - (tick / maxY) * plotH;
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E3DFD6" stroke-width="1"/>`;
      out += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10" fill="#858075">${tick}</text>`;
    }

    // Ideal uniform line (2315 / num_buckets)
    const idealC = NUM_ANS / nBars;
    const idealY = padT + plotH - (idealC / maxY) * plotH;
    out += `<line x1="${padL}" y1="${idealY}" x2="${W - padR}" y2="${idealY}" stroke="#1D4ED8" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    out += `<text x="${W - padR - 4}" y="${idealY - 5}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10" fill="#1D4ED8">Uniform ideal (${idealC.toFixed(1)}/bucket)</text>`;

    // Bars
    stats.buckets.forEach((b, idx) => {
      const x = padL + idx * barW;
      const bh = Math.max(1.5, (b.count / maxY) * plotH);
      const y = padT + plotH - bh;
      const fill = b.count > 120 ? "#E04F16" : b.count > 40 ? "#D97706" : "#2B8A4E";
      out += `<rect class="f1-bar" data-idx="${idx}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(1.5, barW - 0.8).toFixed(2)}" height="${bh.toFixed(2)}" fill="${fill}" opacity="0.88" style="cursor:pointer"/>`;
    });

    // Axes
    out += `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#C2BDB0" stroke-width="1.2"/>`;
    out += `<text x="${padL + plotW / 2}" y="${H - 6}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#57544D">Sorted Feedback Patterns (1 … ${nBars} active out of 243) for "${fig1Word.toUpperCase()}"</text>`;

    svg.innerHTML = out;

    const showBucket = idx => {
      const b = stats.buckets[idx];
      if (!b) return;
      const patArr = decodePattern(b.pat);
      const exStr = b.examples.map(w => w.toUpperCase()).join(", ") + (b.count > b.examples.length ? `, +${b.count - b.examples.length} more` : "");
      document.getElementById("fig1-tooltip").innerHTML = `
        <div style="display:flex; align-items:center; gap:12px;">
          ${renderTilesHTML(fig1Word, patArr, true)}
          <span><strong>${b.count}</strong> answers (${(b.prob * 100).toFixed(2)}%) · <strong>${b.bits.toFixed(2)} bits</strong></span>
        </div>
        <div style="color:var(--ink-2); font-size:11.5px;">Matches: ${exStr}</div>
      `;
    };

    svg.querySelectorAll(".f1-bar").forEach(el => {
      el.addEventListener("mouseenter", () => showBucket(+el.dataset.idx));
      el.addEventListener("click", () => showBucket(+el.dataset.idx));
    });
    showBucket(0);

    // Highlight matching row in Table 01
    document.querySelectorAll("#fig1-table tbody tr").forEach(tr => {
      tr.classList.toggle("highlight", tr.dataset.word === fig1Word);
    });
  }

  document.querySelectorAll("#fig1-presets .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("fig1-input").value = "";
      renderFig1(btn.dataset.word);
    });
  });

  document.getElementById("fig1-input").addEventListener("input", e => {
    const val = e.target.value.replace(/[^a-zA-Z]/g, "").toLowerCase();
    e.target.value = val.toUpperCase();
    const badge = document.getElementById("fig1-val");
    if (val.length < 5) {
      e.target.classList.remove("invalid");
      badge.textContent = "";
      badge.className = "val-status";
      return;
    }
    const st = wordStatus(val);
    e.target.classList.toggle("invalid", !st.ok);
    badge.textContent = st.label;
    badge.className = `val-status ${st.cls}`;
    if (st.ok) renderFig1(val);
  });

  // Table 01
  let table1Sort = "avg_guesses";
  let table1Filter = "answers";
  function renderTable1() {
    let rows = [...DATA.single_words];
    if (table1Filter === "answers") rows = rows.filter(r => r.is_answer);
    rows.sort((a, b) => {
      if (table1Sort === "entropy") return b.entropy - a.entropy;
      if (table1Sort === "exp_rem") return a.exp_rem - b.exp_rem;
      return a.avg_guesses - b.avg_guesses;
    });
    const show = rows.slice(0, 18);
    // Always include audio, fuzzy for contrast if not in top 18
    for (const extra of ["adieu", "audio", "fuzzy"]) {
      const found = singleMap.get(extra);
      if (found && (table1Filter === "all" || found.is_answer) && !show.some(r => r.word === extra)) {
        show.push(found);
      }
    }

    const tbody = document.querySelector("#fig1-table tbody");
    tbody.innerHTML = show.map((r, i) => `
      <tr data-word="${r.word}" class="${r.word === fig1Word ? "highlight" : ""}">
        <td style="color:var(--ink-3);">${i + 1}</td>
        <td style="font-weight:700; letter-spacing:0.06em;">${r.word.toUpperCase()}</td>
        <td>${r.is_answer ? '<span class="badge ans">Answer</span>' : '<span class="badge guess">Guess</span>'}</td>
        <td class="num" style="font-weight:600;">${r.avg_guesses.toFixed(4)}</td>
        <td class="num">${r.entropy.toFixed(4)}</td>
        <td class="num">${r.exp_rem.toFixed(2)}</td>
        <td class="num">${r.max_bucket}</td>
        <td class="num">${r.num_buckets}</td>
      </tr>
    `).join("");

    tbody.querySelectorAll("tr").forEach(tr => {
      tr.addEventListener("click", () => {
        renderFig1(tr.dataset.word);
        document.getElementById("fig1-svg").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  document.querySelectorAll("#table1-sort .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#table1-sort .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      table1Sort = btn.dataset.sort;
      renderTable1();
    });
  });

  document.querySelectorAll("#table1-filter .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#table1-filter .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      table1Filter = btn.dataset.filter;
      renderTable1();
    });
  });

  // =========================================================================
  // FIG 02: Simultaneous Strategy Explorer & Mutual Information Matrix
  // =========================================================================
  let fig2N = 2;
  let fig2Strat = "optimal_answers";

  function renderFig2() {
    const entry = DATA.multiplayer.find(e => e.N === fig2N);
    const strats = [
      { key: "optimal_answers", title: "Optimal (Valid Answers Only)", best: true },
      { key: "optimal_all", title: "Optimal (All Accepted Guesses)", best: false },
      { key: "optimal_disjoint", title: "Optimal (Zero Letter Overlap)", best: false },
      { key: "naive_top_n", title: "Naive Top-N Solo Openers", best: false }
    ];

    document.getElementById("fig2-cards").innerHTML = strats.map(s => {
      const d = entry[s.key];
      const pct = (100 * d.joint_entropy) / MAX_H;
      return `
        <div class="strat-card ${s.best ? "best" : ""}" data-strat="${s.key}" style="cursor:pointer;">
          <div class="strat-head">
            <span class="strat-name">${s.title}</span>
            <span class="strat-bits">${d.joint_entropy.toFixed(4)} b</span>
          </div>
          <div class="word-pills">
            ${d.words.map(w => `<span class="word-pill">${w.toUpperCase()}</span>`).join("")}
          </div>
          <div class="strat-metrics">
            <div><span>% Ceiling</span><b>${pct.toFixed(1)}%</b></div>
            <div><span>Redundancy</span><b style="color:${d.redundancy > 4 && s.key === "naive_top_n" ? "var(--accent)" : "var(--ink)"}">${d.redundancy.toFixed(2)} b</b></div>
            <div><span>E[|S|] Left</span><b>${d.exp_rem.toFixed(2)}</b></div>
            <div><span>Unique T1</span><b>${d.unique_solves} (${d.unique_solve_pct.toFixed(0)}%)</b></div>
            <div><span>R2 Guar.</span><b style="color:var(--green)">${d.round2_guaranteed_pct.toFixed(1)}%</b></div>
            <div><span>Letters / Ov</span><b>${d.unique_letters} / ${d.letter_overlap}</b></div>
          </div>
        </div>
      `;
    }).join("");

    document.querySelectorAll("#fig2-cards .strat-card").forEach(card => {
      card.addEventListener("click", () => {
        fig2Strat = card.dataset.strat;
        document.querySelectorAll("#fig2-strat-select .btn-seg").forEach(b => {
          b.classList.toggle("active", b.dataset.strat === fig2Strat);
        });
        renderMI();
      });
    });

    renderMI();
  }

  function renderMI() {
    const entry = DATA.multiplayer.find(e => e.N === fig2N);
    const d = entry[fig2Strat];
    const N = d.words.length;
    const mi = d.pairwise_mi;

    let html = `<table class="mi-matrix"><thead><tr><th></th>`;
    for (let j = 0; j < N; j++) html += `<th>${d.words[j].toUpperCase()}</th>`;
    html += `</tr></thead><tbody>`;

    for (let i = 0; i < N; i++) {
      html += `<tr><th>${d.words[i].toUpperCase()}</th>`;
      for (let j = 0; j < N; j++) {
        const val = mi[i][j];
        if (i === j) {
          html += `<td style="background:#EFECE5; color:#171614;">${val.toFixed(2)}b</td>`;
        } else {
          // Heat intensity for mutual information (0..5 bits)
          const t = Math.min(1, val / 4.8);
          const bg = `rgba(224, 79, 22, ${(0.08 + t * 0.72).toFixed(2)})`;
          const col = t > 0.52 ? "#fff" : "#171614";
          html += `<td style="background:${bg}; color:${col};">${val.toFixed(2)}b</td>`;
        }
      }
      html += `</tr>`;
    }
    html += `</tbody></table>`;
    document.getElementById("fig2-mi-table").innerHTML = html;

    const avgPairMI = (() => {
      let sum = 0, cnt = 0;
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { sum += mi[i][j]; cnt++; }
      return cnt ? sum / cnt : 0;
    })();

    document.getElementById("fig2-mi-explain").innerHTML = `
      <div style="font-family:var(--font-mono); font-size:12px; color:var(--ink); margin-bottom:8px;">
        <strong>${d.label}</strong> · Sum ΣH(Pᵢ) = <strong>${d.sum_entropy.toFixed(2)} bits</strong> → Joint H = <strong>${d.joint_entropy.toFixed(3)} bits</strong>
      </div>
      <p style="margin:0 0 8px;">
        Total correlation (redundancy) is <strong>${d.redundancy.toFixed(2)} bits</strong>, with an average pairwise
        mutual information of <strong>${avgPairMI.toFixed(2)} bits</strong> per player pair.
      </p>
      <p style="margin:0; font-family:var(--font-mono); font-size:11.5px; color:var(--ink-3);">
        Worst-case Turn-1 collision (${d.max_bucket} words): ${d.worst_bucket_examples.slice(0, 8).map(w => w.toUpperCase()).join(", ")}
      </p>
    `;
  }

  document.querySelectorAll("#fig2-n-select .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#fig2-n-select .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      fig2N = +btn.dataset.n;
      renderFig2();
    });
  });

  document.querySelectorAll("#fig2-strat-select .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#fig2-strat-select .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      fig2Strat = btn.dataset.strat;
      renderMI();
    });
  });

  // =========================================================================
  // FIG 03: Scaling Curve + Chain-Rule Marginal Waterfall
  // =========================================================================
  let fig3Metric = "entropy";

  function renderFig3() {
    const svg = document.getElementById("fig3-svg");
    const W = 920, H = 290, padL = 56, padR = 170, padT = 22, padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const Ns = [1, 2, 3, 4, 5];
    const getVal = (n, key) => {
      if (n === 1) {
        const d = DATA.n1_best_entropy;
        if (fig3Metric === "entropy") return d.joint_entropy;
        if (fig3Metric === "exp_rem") return d.exp_rem;
        return d.round2_guaranteed_pct;
      }
      const d = DATA.multiplayer.find(e => e.N === n)[key];
      if (fig3Metric === "entropy") return d.joint_entropy;
      if (fig3Metric === "exp_rem") return d.exp_rem;
      return d.round2_guaranteed_pct;
    };

    const series = [
      { key: "optimal_all", name: "Optimal (All)", color: "#E04F16", dash: "" },
      { key: "optimal_disjoint", name: "Zero-Overlap", color: "#1D4ED8", dash: "5 3" },
      { key: "optimal_answers", name: "Answers Only", color: "#2B8A4E", dash: "2 3" },
      { key: "naive_top_n", name: "Naive Top-N", color: "#858075", dash: "" }
    ];

    const yMin = fig3Metric === "entropy" ? 5 : 0;
    const yMax = fig3Metric === "entropy" ? 11.5 : fig3Metric === "exp_rem" ? 65 : 105;
    const xPos = n => padL + ((n - 1) / 4) * plotW;
    const yPos = v => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    let out = "";
    const ticks = fig3Metric === "entropy" ? [5, 6, 7, 8, 9, 10, 11] :
                  fig3Metric === "exp_rem" ? [0, 10, 20, 30, 40, 50, 60] :
                  [0, 25, 50, 75, 100];

    for (const t of ticks) {
      const y = yPos(t);
      out += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#E3DFD6" stroke-width="1"/>`;
      const lbl = fig3Metric === "r2" ? `${t}%` : `${t}`;
      out += `<text x="${padL - 10}" y="${y + 4}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#858075">${lbl}</text>`;
    }

    // Ceiling line for entropy
    if (fig3Metric === "entropy") {
      const cy = yPos(MAX_H);
      out += `<line x1="${padL}" y1="${cy}" x2="${W - padR}" y2="${cy}" stroke="#E04F16" stroke-width="1.2" stroke-dasharray="4 4"/>`;
      out += `<text x="${W - padR - 4}" y="${cy - 6}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="600" fill="#E04F16">Shannon Ceiling: log₂(2315) = 11.177 bits</text>`;
    }

    // X-axis ticks
    for (const n of Ns) {
      const x = xPos(n);
      out += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + plotH}" stroke="#ECE8DF" stroke-width="1"/>`;
      out += `<text x="${x}" y="${H - 10}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11.5" font-weight="600" fill="#171614">N = ${n}</text>`;
    }

    // Series lines + points
    series.forEach((s, si) => {
      const pts = Ns.map(n => [xPos(n), yPos(getVal(n, s.key)), getVal(n, s.key)]);
      const dStr = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
      out += `<path d="${dStr}" fill="none" stroke="${s.color}" stroke-width="${si === 0 ? 2.8 : 2}" stroke-dasharray="${s.dash}"/>`;
      pts.forEach(([x, y, v], i) => {
        out += `<circle cx="${x}" cy="${y}" r="${si === 0 ? 4.5 : 3.5}" fill="#fff" stroke="${s.color}" stroke-width="2"/>`;
        if (si === 0 || (si === 3 && i > 0)) {
          const dy = si === 0 ? -10 : 15;
          const lbl = fig3Metric === "entropy" ? v.toFixed(2) : fig3Metric === "exp_rem" ? v.toFixed(1) : `${v.toFixed(0)}%`;
          out += `<text x="${x}" y="${y + dy}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="${s.color}">${lbl}</text>`;
        }
      });

      // Legend on right
      const ly = padT + 24 + si * 24;
      out += `<line x1="${W - padR + 18}" y1="${ly}" x2="${W - padR + 40}" y2="${ly}" stroke="${s.color}" stroke-width="2.5" stroke-dasharray="${s.dash}"/>`;
      out += `<text x="${W - padR + 48}" y="${ly + 4}" font-family="JetBrains Mono, monospace" font-size="11" fill="#171614">${s.name}</text>`;
    });

    svg.innerHTML = out;

    // Chain-rule waterfall for N=5 valid answers
    const wf = document.getElementById("fig3-waterfall");
    const n5 = DATA.multiplayer.find(e => e.N === 5).optimal_answers;
    const wfW = 920, wfH = 110, barY = 26, barH = 38;
    const scale = (wfW - 24) / MAX_H;
    const colors = ["#171614", "#E04F16", "#2B8A4E", "#1D4ED8", "#C9921A"];
    let x = 12, wfOut = "";
    n5.marginal_gains.forEach((g, i) => {
      const w = g * scale;
      wfOut += `<rect x="${x.toFixed(1)}" y="${barY}" width="${Math.max(2, w - 2).toFixed(1)}" height="${barH}" rx="3" fill="${colors[i]}"/>`;
      if (w > 54) {
        wfOut += `<text x="${(x + w / 2).toFixed(1)}" y="${barY + 17}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" fill="#fff">${n5.words[i].toUpperCase()}</text>`;
        wfOut += `<text x="${(x + w / 2).toFixed(1)}" y="${barY + 31}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="rgba(255,255,255,0.88)">+${g.toFixed(2)}b</text>`;
      } else {
        wfOut += `<text x="${(x + w / 2).toFixed(1)}" y="${barY - 6}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9.5" font-weight="600" fill="${colors[i]}">${n5.words[i].toUpperCase()} +${g.toFixed(2)}b</text>`;
      }
      x += w;
    });
    // Remaining gap to ceiling
    const gapW = (MAX_H - n5.joint_entropy) * scale;
    wfOut += `<rect x="${x.toFixed(1)}" y="${barY}" width="${Math.max(2, gapW).toFixed(1)}" height="${barH}" rx="2" fill="#E6E2D8" stroke="#C2BDB0" stroke-dasharray="2 2"/>`;
    wfOut += `<text x="12" y="92" font-family="JetBrains Mono, monospace" font-size="11" fill="#57544D">P1: +${n5.marginal_gains[0].toFixed(2)}b → P2: +${n5.marginal_gains[1].toFixed(2)}b → P3: +${n5.marginal_gains[2].toFixed(2)}b → P4: +${n5.marginal_gains[3].toFixed(2)}b → P5: +${n5.marginal_gains[4].toFixed(2)}b  |  Total = ${n5.joint_entropy.toFixed(4)} / ${MAX_H.toFixed(4)} bits (${((100 * n5.joint_entropy) / MAX_H).toFixed(2)}%)</text>`;
    wf.innerHTML = wfOut;
  }

  document.querySelectorAll("#fig3-metric .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#fig3-metric .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      fig3Metric = btn.dataset.m;
      renderFig3();
    });
  });

  // =========================================================================
  // FIG 04: 26-Letter Presence Entropy & Positional Coverage Matrix
  // =========================================================================
  let fig4Mode = "n5_ans";

  function renderFig4() {
    const modeMap = {
      n5_ans: DATA.multiplayer.find(e => e.N === 5).optimal_answers,
      n4_ans: DATA.multiplayer.find(e => e.N === 4).optimal_answers,
      n5_opt: DATA.multiplayer.find(e => e.N === 5).optimal_all,
      n5_disj: DATA.multiplayer.find(e => e.N === 5).optimal_disjoint
    };
    const d = modeMap[fig4Mode];
    const counts = {};
    for (const w of d.words) {
      for (const ch of w) counts[ch] = (counts[ch] || 0) + 1;
    }

    const repeated = Object.entries(counts).filter(([, c]) => c > 1).map(([ch, c]) => `${ch.toUpperCase()}×${c}`);
    const skipped = DATA.letter_stats.map(s => s.letter).filter(ch => !counts[ch]).map(ch => ch.toUpperCase());

    document.getElementById("fig4-summary").innerHTML = `
      Words: <strong>${d.words.map(w => w.toUpperCase()).join(" · ")}</strong> &nbsp;|&nbsp;
      Joint H = <strong style="color:var(--accent)">${d.joint_entropy.toFixed(4)} bits</strong> &nbsp;|&nbsp;
      Unique T1 = <strong>${d.unique_solves}/2315</strong> &nbsp;|&nbsp;
      Repeated: <strong>${repeated.length ? repeated.join(", ") : "None"}</strong> &nbsp;|&nbsp;
      Skipped: <strong>${skipped.join(", ")}</strong>
    `;

    // Sort letters by binary entropy descending so high-value vs rare letters are obvious
    const sorted = [...DATA.letter_stats].sort((a, b) => b.binary_entropy - a.binary_entropy);
    const maxPos = Math.max(...sorted.flatMap(s => s.pos));

    document.getElementById("fig4-grid").innerHTML = sorted.map(s => {
      const c = counts[s.letter] || 0;
      const cls = c === 0 ? "uncovered" : c === 1 ? "covered-1" : "covered-multi";
      const badge = c > 1 ? `×${c}` : "";
      const bars = s.pos.map(v => {
        const h = Math.max(2, Math.round((v / maxPos) * 16));
        return `<div class="alpha-bar" style="height:${h}px"></div>`;
      }).join("");
      return `
        <div class="alpha-cell ${cls}" title="${s.letter.toUpperCase()}: in ${s.word_pct}% of answers (H_b=${s.binary_entropy} bits), slots=[${s.pos.join(",")}]">
          <div class="alpha-char">${s.letter.toUpperCase()}<span style="font-size:10px; color:var(--accent);">${badge}</span></div>
          <div class="alpha-bits">${s.binary_entropy.toFixed(2)}b</div>
          <div class="alpha-bars">${bars}</div>
        </div>
      `;
    }).join("");
  }

  document.querySelectorAll("#fig4-toggle .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#fig4-toggle .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      fig4Mode = btn.dataset.mode;
      renderFig4();
    });
  });

  // =========================================================================
  // FIG 05: Live N-Player Sandbox & Simultaneous Game Simulator
  // =========================================================================
  let fig5N = 3;
  let fig5Words = ["crane", "dough", "spilt"];
  let fig5LastEval = null;

  function loadFig5Preset(presetKey) {
    if (fig5N === 1) {
      fig5Words = presetKey === "optimal_answers" ? ["raise"] : ["soare"];
    } else {
      const entry = DATA.multiplayer.find(e => e.N === fig5N);
      fig5Words = [...entry[presetKey].words];
    }
    renderFig5Inputs();
    updateFig5Eval();
  }

  function renderFig5Inputs() {
    const wrap = document.getElementById("fig5-inputs");
    wrap.innerHTML = fig5Words.map((w, i) => {
      const st = wordStatus(w);
      const soloH = st.ok ? ` · ${evalSingleWord(w).entropy.toFixed(2)}b` : "";
      return `
        <div class="player-slot">
          <label>Player ${i + 1}</label>
          <input type="text" class="word-input f5-word ${st.ok ? "" : "invalid"}" data-idx="${i}" maxlength="5" value="${w.toUpperCase()}">
          <span class="val-status ${st.cls}" id="f5-st-${i}">${st.label}${soloH}</span>
        </div>
      `;
    }).join("");

    wrap.querySelectorAll(".f5-word").forEach(inp => {
      inp.addEventListener("input", () => {
        const idx = +inp.dataset.idx;
        const val = inp.value.replace(/[^a-zA-Z]/g, "").toLowerCase();
        inp.value = val.toUpperCase();
        fig5Words[idx] = val;
        const st = wordStatus(val);
        inp.classList.toggle("invalid", !st.ok);
        const stEl = document.getElementById(`f5-st-${idx}`);
        const soloH = st.ok ? ` · ${evalSingleWord(val).entropy.toFixed(2)}b` : "";
        stEl.textContent = `${st.label}${soloH}`;
        stEl.className = `val-status ${st.cls}`;
        if (fig5Words.every(w => wordStatus(w).ok)) updateFig5Eval();
      });
    });
  }

  function updateFig5Eval() {
    const res = evalWordSet(fig5Words);
    if (!res) return;
    fig5LastEval = res;
    const pctCeiling = (100 * res.joint_entropy) / MAX_H;

    document.getElementById("fig5-kpis").innerHTML = `
      <div class="kpi-box">
        <div class="kpi-label">Joint Entropy</div>
        <div class="kpi-num accent">${res.joint_entropy.toFixed(4)} b</div>
        <div class="kpi-hint">${pctCeiling.toFixed(2)}% of ceiling</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Redundancy C</div>
        <div class="kpi-num">${res.redundancy.toFixed(2)} b</div>
        <div class="kpi-hint">ΣH=${res.sum_entropy.toFixed(2)}b</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Expected Pool E[|S|]</div>
        <div class="kpi-num">${res.exp_rem.toFixed(3)}</div>
        <div class="kpi-hint">max collision: ${res.max_bucket}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Unique on Turn 1</div>
        <div class="kpi-num green">${res.unique_solves}</div>
        <div class="kpi-hint">${res.unique_solve_pct.toFixed(1)}% of 2,315</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Round-2 Guaranteed</div>
        <div class="kpi-num blue">${res.round2_guaranteed_pct.toFixed(2)}%</div>
        <div class="kpi-hint">buckets of size ≤ ${res.N}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Letter Coverage</div>
        <div class="kpi-num">${res.unique_letters} / 26</div>
        <div class="kpi-hint">${res.letter_overlap} overlap${res.letter_overlap === 1 ? "" : "s"}</div>
      </div>
    `;

    document.getElementById("fig5-worst").innerHTML = `
      Worst-case Turn-1 collision (${res.max_bucket} answers share identical feedback):
      <strong>${res.worst_bucket_examples.map(w => w.toUpperCase()).join(", ")}</strong>
    `;

    renderFig5Sim();
  }

  function renderFig5Sim() {
    const secretInp = document.getElementById("fig5-secret");
    const secret = secretInp.value.replace(/[^a-zA-Z]/g, "").toLowerCase();
    if (secret.length !== 5 || !fig5LastEval) return;

    const words = fig5LastEval.words;
    const patterns = words.map(w => getPattern(w, secret));

    // Render each player's simultaneous Turn-1 feedback
    document.getElementById("fig5-sim-rows").innerHTML = words.map((w, i) => `
      <div class="sim-player-row">
        <span class="sim-player-tag">Player ${i + 1}</span>
        ${renderTilesHTML(w, decodePattern(patterns[i]), false)}
      </div>
    `).join("");

    // Filter all 2,315 answers consistent with all N patterns simultaneously
    const survivors = [];
    for (let i = 0; i < NUM_ANS; i++) {
      const a = ANSWERS[i];
      let ok = true;
      for (let k = 0; k < words.length; k++) {
        if (getPattern(words[k], a) !== patterns[k]) {
          ok = false;
          break;
        }
      }
      if (ok) survivors.push(a);
    }

    const r1Hit = words.includes(secret);
    const verdict = r1Hit
      ? `<span style="color:var(--green); font-weight:700;">SOLVED ON ROUND 1!</span>`
      : survivors.length <= words.length
      ? `<span style="color:var(--green); font-weight:700;">GUARANTEED ROUND-2 WIN</span> (${survivors.length} survivor${survivors.length === 1 ? "" : "s"} ≤ ${words.length} player${words.length === 1 ? "" : "s"})`
      : `<span style="color:var(--accent); font-weight:700;">${survivors.length} SURVIVORS</span> (${words.length} players can eliminate ${words.length} on Round 2)`;

    const pills = survivors.slice(0, 30).map(a =>
      `<span class="cand-pill ${a === secret ? "target" : ""}">${a.toUpperCase()}</span>`
    ).join("") + (survivors.length > 30 ? `<span class="cand-pill">+${survivors.length - 30} more</span>` : "");

    document.getElementById("fig5-survivors").innerHTML = `
      <div>2,315 answers → <strong>${survivors.length}</strong> consistent with pooled Round-1 feedback · ${verdict}</div>
      <div class="cand-pills">${pills}</div>
    `;
  }

  document.querySelectorAll("#fig5-n .btn-seg").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#fig5-n .btn-seg").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      fig5N = +btn.dataset.n;
      loadFig5Preset("optimal_answers");
    });
  });

  document.querySelectorAll("#fig5-presets .chip").forEach(btn => {
    btn.addEventListener("click", () => loadFig5Preset(btn.dataset.preset));
  });

  document.querySelectorAll("#fig5-duos .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      fig5N = 2;
      document.querySelectorAll("#fig5-n .btn-seg").forEach(b => b.classList.toggle("active", +b.dataset.n === 2));
      fig5Words = btn.dataset.duo.split(",");
      renderFig5Inputs();
      updateFig5Eval();
    });
  });

  document.getElementById("fig5-secret").addEventListener("input", e => {
    const val = e.target.value.replace(/[^a-zA-Z]/g, "").toLowerCase();
    e.target.value = val.toUpperCase();
    if (val.length === 5) renderFig5Sim();
  });

  document.getElementById("fig5-rand").addEventListener("click", () => {
    const pick = ANSWERS[Math.floor(Math.random() * NUM_ANS)];
    document.getElementById("fig5-secret").value = pick.toUpperCase();
    renderFig5Sim();
  });

  document.getElementById("fig5-hardest").addEventListener("click", () => {
    if (fig5LastEval && fig5LastEval.worst_bucket_examples.length > 0) {
      document.getElementById("fig5-secret").value = fig5LastEval.worst_bucket_examples[0].toUpperCase();
      renderFig5Sim();
    }
  });

  // --- Initial Render ---
  renderTable1();
  renderFig1("raise");
  renderFig2();
  renderFig3();
  renderFig4();
  renderFig5Inputs();
  updateFig5Eval();
})();
