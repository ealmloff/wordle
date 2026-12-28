#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <numeric>
#include <omp.h>
#include <random>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

using namespace std;

static constexpr int NUM_PATTERNS = 243;

struct WordList {
    vector<string> answers;
    vector<string> guesses; // answers first, then allowed_only
    int num_answers = 0;
    int num_guesses = 0;
    vector<uint32_t> letter_mask;
    vector<uint8_t> unique_letters;
    vector<uint8_t> pat; // flat [g * num_answers + a]
};

inline uint8_t compute_pattern(const string& guess, const string& target) {
    uint8_t res[5] = {0, 0, 0, 0, 0};
    uint8_t rem[26] = {0};
    for (int i = 0; i < 5; ++i) {
        if (guess[i] == target[i]) {
            res[i] = 2;
        } else {
            rem[target[i] - 'a']++;
        }
    }
    for (int i = 0; i < 5; ++i) {
        if (res[i] == 0) {
            int c = guess[i] - 'a';
            if (rem[c] > 0) {
                res[i] = 1;
                rem[c]--;
            }
        }
    }
    uint8_t code = 0;
    uint8_t p3 = 1;
    for (int i = 0; i < 5; ++i) {
        code += res[i] * p3;
        p3 *= 3;
    }
    return code;
}

WordList load_words(const string& ans_path, const string& allow_path) {
    WordList wl;
    auto read_file = [](const string& path) {
        vector<string> out;
        ifstream f(path);
        string s;
        while (f >> s) {
            if (s.size() == 5) out.push_back(s);
        }
        return out;
    };
    wl.answers = read_file(ans_path);
    auto allowed = read_file(allow_path);
    wl.guesses = wl.answers;
    wl.guesses.insert(wl.guesses.end(), allowed.begin(), allowed.end());
    wl.num_answers = (int)wl.answers.size();
    wl.num_guesses = (int)wl.guesses.size();

    wl.letter_mask.resize(wl.num_guesses);
    wl.unique_letters.resize(wl.num_guesses);
    for (int g = 0; g < wl.num_guesses; ++g) {
        uint32_t m = 0;
        for (char c : wl.guesses[g]) m |= (1u << (c - 'a'));
        wl.letter_mask[g] = m;
        wl.unique_letters[g] = (uint8_t)__builtin_popcount(m);
    }

    wl.pat.resize((size_t)wl.num_guesses * wl.num_answers);
    #pragma omp parallel for schedule(static)
    for (int g = 0; g < wl.num_guesses; ++g) {
        uint8_t* row = &wl.pat[(size_t)g * wl.num_answers];
        for (int a = 0; a < wl.num_answers; ++a) {
            row[a] = compute_pattern(wl.guesses[g], wl.answers[a]);
        }
    }
    return wl;
}

struct SingleStats {
    int idx;
    double entropy;
    double exp_rem;
    int max_bucket;
    int num_buckets;
    int unique_solves;
    bool is_answer;
    double avg_guesses; // computed for top/notable words
};

SingleStats eval_single(const WordList& wl, int g) {
    int counts[NUM_PATTERNS] = {0};
    const uint8_t* row = &wl.pat[(size_t)g * wl.num_answers];
    int A = wl.num_answers;
    for (int a = 0; a < A; ++a) counts[row[a]]++;

    double H = 0.0;
    double sq_sum = 0.0;
    int max_b = 0;
    int num_b = 0;
    int uniq = 0;
    double invA = 1.0 / A;
    for (int p = 0; p < NUM_PATTERNS; ++p) {
        int c = counts[p];
        if (c > 0) {
            num_b++;
            if (c > max_b) max_b = c;
            if (c == 1) uniq++;
            double prob = c * invA;
            H -= prob * log2(prob);
            sq_sum += (double)c * c;
        }
    }
    return {g, H, sq_sum * invA, max_b, num_b, uniq, g < A, 0.0};
}

// Fast greedy-entropy solver with answer preference to compute full-game average guesses for N=1
double simulate_single_full_game(const WordList& wl, int opener, int* dist_out = nullptr) {
    int A = wl.num_answers;
    int G = wl.num_guesses;
    if (dist_out) for (int i = 0; i <= 7; ++i) dist_out[i] = 0;

    // Pre-group answers by opener pattern
    vector<vector<int>> buckets(NUM_PATTERNS);
    const uint8_t* row0 = &wl.pat[(size_t)opener * A];
    for (int a = 0; a < A; ++a) {
        buckets[row0[a]].push_back(a);
    }

    // Recursive solver returning total guesses needed for all answers in `cands` starting at `depth`
    // Using exact entropy maximization with small bonus for candidates in `cands`
    auto solve_bucket = [&](auto&& self, const vector<int>& cands, int depth) -> int {
        int n = (int)cands.size();
        if (n == 0) return 0;
        if (n == 1) {
            if (dist_out) dist_out[min(depth, 7)]++;
            return depth;
        }
        if (n == 2) {
            // Guess first candidate: 1 wins at depth, 1 wins at depth+1
            if (dist_out) {
                dist_out[min(depth, 7)]++;
                dist_out[min(depth + 1, 7)]++;
            }
            return depth + (depth + 1);
        }

        // Find best guess maximizing expected information + p_solve bonus
        int best_g = cands[0];
        double best_score = -1e9;
        // Mark candidates for O(1) membership
        // For small n <= 20, we can check all guesses or a smart subset
        vector<uint8_t> is_cand(A, 0);
        for (int a : cands) is_cand[a] = 1;

        double invN = 1.0 / n;
        int counts[NUM_PATTERNS] = {0};
        int touched[NUM_PATTERNS];

        // Check all valid guesses
        for (int g = 0; g < G; ++g) {
            const uint8_t* row = &wl.pat[(size_t)g * A];
            int nt = 0;
            for (int a : cands) {
                uint8_t p = row[a];
                if (counts[p] == 0) touched[nt++] = p;
                counts[p]++;
            }
            double H = 0.0;
            int max_b = 0;
            for (int i = 0; i < nt; ++i) {
                int c = counts[touched[i]];
                if (c > max_b) max_b = c;
                double pr = c * invN;
                H -= pr * log2(pr);
                counts[touched[i]] = 0;
            }
            if (max_b == n) continue; // useless guess
            // Score: H + bonus if g is in cands (probability 1/n of immediate solve saves ~1+ guess)
            double bonus = (g < A && is_cand[g]) ? (1.0 / n) * 1.15 : 0.0;
            double score = H + bonus;
            if (score > best_score) {
                best_score = score;
                best_g = g;
            }
        }

        // Partition by best_g
        unordered_map<uint8_t, vector<int>> sub;
        const uint8_t* brow = &wl.pat[(size_t)best_g * A];
        int total = 0;
        for (int a : cands) {
            uint8_t p = brow[a];
            if (p == 242) { // all green = solved at `depth`
                if (dist_out) dist_out[min(depth, 7)]++;
                total += depth;
            } else {
                sub[p].push_back(a);
            }
        }
        for (auto& kv : sub) {
            total += self(self, kv.second, depth + 1);
        }
        return total;
    };

    int total_guesses = 0;
    for (int p = 0; p < NUM_PATTERNS; ++p) {
        if (buckets[p].empty()) continue;
        if (p == 242) {
            // Solved on turn 1
            if (dist_out) dist_out[1] += (int)buckets[p].size();
            total_guesses += (int)buckets[p].size();
        } else {
            total_guesses += solve_bucket(solve_bucket, buckets[p], 2);
        }
    }
    return (double)total_guesses / A;
}

// Evaluate an N-word set exactly
struct SetMetrics {
    vector<int> words;
    double joint_entropy = 0.0;
    double sum_entropy = 0.0;
    double redundancy = 0.0; // sum_entropy - joint_entropy (Total Correlation)
    double exp_rem = 0.0;
    int max_bucket = 0;
    int num_buckets = 0;
    int unique_solves = 0;
    int round2_guaranteed = 0; // buckets with size <= N (plus round 1 hits)
    int unique_letters = 0;
    int letter_overlap = 0;
    double avg_rounds = 0.0;
    vector<double> marginal_gains;
    vector<vector<double>> pairwise_mi;
    vector<string> worst_bucket_examples;
};

struct Partition {
    vector<int> bucket_id; // size A
    int num_buckets = 0;
    // Non-singleton answers for fast evaluation of adding 1 more word
    vector<int> active_ans;
    vector<int> active_bid;
    int num_active_buckets = 0;
    double fixed_H_contrib = 0.0; // contribution of singleton buckets to H
    double fixed_sq_contrib = 0.0; // contribution of singleton buckets to sum(c^2)
};

Partition build_partition(const WordList& wl, const vector<int>& words) {
    int A = wl.num_answers;
    Partition part;
    part.bucket_id.assign(A, 0);
    int num_b = 1;
    vector<int> counts;
    vector<uint64_t> keys(A);
    vector<int> order(A);

    for (int w : words) {
        const uint8_t* row = &wl.pat[(size_t)w * A];
        for (int a = 0; a < A; ++a) {
            keys[a] = ((uint64_t)part.bucket_id[a] << 8) | row[a];
            order[a] = a;
        }
        sort(order.begin(), order.end(), [&](int i, int j) { return keys[i] < keys[j]; });
        int new_id = 0;
        part.bucket_id[order[0]] = 0;
        for (int i = 1; i < A; ++i) {
            if (keys[order[i]] != keys[order[i - 1]]) new_id++;
            part.bucket_id[order[i]] = new_id;
        }
        num_b = new_id + 1;
    }
    part.num_buckets = num_b;

    counts.assign(num_b, 0);
    for (int a = 0; a < A; ++a) counts[part.bucket_id[a]]++;

    vector<int> remap(num_b, -1);
    int active_b = 0;
    int singletons = 0;
    for (int b = 0; b < num_b; ++b) {
        if (counts[b] == 1) {
            singletons++;
        } else if (counts[b] > 1) {
            remap[b] = active_b++;
        }
    }
    part.num_active_buckets = active_b;
    double invA = 1.0 / A;
    part.fixed_H_contrib = singletons * (invA * log2((double)A));
    part.fixed_sq_contrib = (double)singletons;

    for (int a = 0; a < A; ++a) {
        int rb = remap[part.bucket_id[a]];
        if (rb >= 0) {
            part.active_ans.push_back(a);
            part.active_bid.push_back(rb);
        }
    }
    return part;
}

// Fast entropy evaluation of adding candidate guess `g` to an existing Partition
inline pair<double, double> eval_add_word(const WordList& wl, const Partition& part, int g) {
    int A = wl.num_answers;
    int M = (int)part.active_ans.size();
    if (M == 0) {
        return {part.fixed_H_contrib, part.fixed_sq_contrib / A};
    }
    const uint8_t* row = &wl.pat[(size_t)g * A];
    // Encode (active_bid, pat) into uint32_t and sort (M is small, typically <= 2315 and for N>=3 <= 400)
    // Stack buffer for speed
    uint32_t keys[2315];
    for (int i = 0; i < M; ++i) {
        keys[i] = ((uint32_t)part.active_bid[i] << 8) | row[part.active_ans[i]];
    }
    sort(keys, keys + M);

    double H = part.fixed_H_contrib;
    double sq = part.fixed_sq_contrib;
    double invA = 1.0 / A;
    double log2A = log2((double)A);
    int i = 0;
    while (i < M) {
        int j = i + 1;
        while (j < M && keys[j] == keys[i]) j++;
        int c = j - i;
        if (c == 1) {
            H += invA * log2A;
            sq += 1.0;
        } else {
            double pr = c * invA;
            H -= pr * log2(pr);
            sq += (double)c * c;
        }
        i = j;
    }
    return {H, sq * invA};
}

SetMetrics evaluate_set_full(const WordList& wl, const vector<int>& words, const vector<SingleStats>& single_stats) {
    int A = wl.num_answers;
    int N = (int)words.size();
    SetMetrics m;
    m.words = words;

    // Letter coverage
    uint32_t combined_mask = 0;
    for (int w : words) combined_mask |= wl.letter_mask[w];
    m.unique_letters = __builtin_popcount(combined_mask);
    m.letter_overlap = 5 * N - m.unique_letters;

    // Sum of individual entropies
    m.sum_entropy = 0.0;
    for (int w : words) m.sum_entropy += single_stats[w].entropy;

    // Chain-rule marginal gains
    double prev_H = 0.0;
    vector<int> prefix;
    for (int i = 0; i < N; ++i) {
        prefix.push_back(words[i]);
        auto part = build_partition(wl, prefix);
        // Compute H of prefix
        vector<int> cnt(part.num_buckets, 0);
        for (int a = 0; a < A; ++a) cnt[part.bucket_id[a]]++;
        double H = 0.0;
        double invA = 1.0 / A;
        for (int c : cnt) {
            if (c > 0) {
                double pr = c * invA;
                H -= pr * log2(pr);
            }
        }
        m.marginal_gains.push_back(H - prev_H);
        prev_H = H;
    }
    m.joint_entropy = prev_H;
    m.redundancy = m.sum_entropy - m.joint_entropy;

    // Full partition stats
    auto part = build_partition(wl, words);
    vector<vector<int>> buckets(part.num_buckets);
    for (int a = 0; a < A; ++a) buckets[part.bucket_id[a]].push_back(a);

    double sq_sum = 0.0;
    int max_b = 0;
    int max_b_idx = 0;
    int uniq = 0;
    int r2_guar = 0;
    set<int> word_set(words.begin(), words.end());

    // Simulate average rounds for N simultaneous players:
    // Round 1: submit `words`. If target in `words`, solved in 1 round.
    // Else if remaining bucket size <= N, all remaining candidates are submitted simultaneously in Round 2 -> solved in 2 rounds!
    // Else if remaining bucket size > N: in Round 2, N players pick N distinct remaining candidates (if <= 2N, solved in 2 or 3 rounds;
    // even better, we simulate exact Round-2 simultaneous guesses by picking the N candidates in the bucket).
    double total_rounds = 0.0;

    for (int b = 0; b < part.num_buckets; ++b) {
        int c = (int)buckets[b].size();
        sq_sum += (double)c * c;
        if (c > max_b) {
            max_b = c;
            max_b_idx = b;
        }
        if (c == 1) uniq++;
        if (c <= N) r2_guar += c;

        // Check how many in this bucket are solved in Round 1
        int r1_hits = 0;
        for (int a : buckets[b]) {
            if (word_set.count(a)) r1_hits++;
        }
        int rem = c - r1_hits;
        total_rounds += r1_hits * 1.0;
        if (rem > 0) {
            if (rem <= N) {
                total_rounds += rem * 2.0;
            } else {
                // Round 2: N players guess N distinct candidates from `rem`.
                // Those N win in Round 2; the remaining `rem - N` get N fresh patterns (almost always uniquely identifying them -> win in Round 3).
                // Let's simulate exact Round 2->3 split for those remaining!
                vector<int> rem_ans;
                for (int a : buckets[b]) if (!word_set.count(a)) rem_ans.push_back(a);
                // Pick first N candidates as Round 2 guesses
                vector<int> r2_guesses(rem_ans.begin(), rem_ans.begin() + N);
                total_rounds += N * 2.0;
                // Remaining answers
                vector<int> r3_ans(rem_ans.begin() + N, rem_ans.end());
                // Partition r3_ans by r2_guesses
                map<vector<uint8_t>, int> sub;
                for (int a : r3_ans) {
                    vector<uint8_t> sig(N);
                    for (int k = 0; k < N; ++k) sig[k] = wl.pat[(size_t)r2_guesses[k] * A + a];
                    sub[sig]++;
                }
                for (auto& kv : sub) {
                    int sc = kv.second;
                    if (sc <= N) {
                        total_rounds += sc * 3.0;
                    } else {
                        total_rounds += N * 3.0 + (sc - N) * 4.0;
                    }
                }
            }
        }
    }

    m.exp_rem = sq_sum / A;
    m.max_bucket = max_b;
    m.num_buckets = part.num_buckets;
    m.unique_solves = uniq;
    m.round2_guaranteed = r2_guar;
    m.avg_rounds = total_rounds / A;

    for (int i = 0; i < min((int)buckets[max_b_idx].size(), 10); ++i) {
        m.worst_bucket_examples.push_back(wl.answers[buckets[max_b_idx][i]]);
    }

    // Pairwise Mutual Information Matrix I(P_i; P_j) = H(P_i) + H(P_j) - H(P_i, P_j)
    m.pairwise_mi.assign(N, vector<double>(N, 0.0));
    for (int i = 0; i < N; ++i) {
        m.pairwise_mi[i][i] = single_stats[words[i]].entropy;
        auto pi = build_partition(wl, {words[i]});
        for (int j = i + 1; j < N; ++j) {
            auto [Hij, _] = eval_add_word(wl, pi, words[j]);
            double mi = single_stats[words[i]].entropy + single_stats[words[j]].entropy - Hij;
            if (mi < 0) mi = 0;
            m.pairwise_mi[i][j] = mi;
            m.pairwise_mi[j][i] = mi;
        }
    }
    return m;
}

// Coordinate ascent to optimize an N-word set over `cand_pool` (with optional disjoint-letter constraint)
vector<int> optimize_set(
    const WordList& wl,
    vector<int> init_words,
    const vector<int>& cand_pool,
    bool disjoint_only
) {
    int N = (int)init_words.size();
    vector<int> cur = init_words;

    for (int iter = 0; iter < 15; ++iter) {
        bool improved = false;
        for (int pos = 0; pos < N; ++pos) {
            vector<int> others;
            uint32_t others_mask = 0;
            for (int i = 0; i < N; ++i) {
                if (i != pos) {
                    others.push_back(cur[i]);
                    others_mask |= wl.letter_mask[cur[i]];
                }
            }
            auto part = build_partition(wl, others);
            auto [cur_H, cur_rem] = eval_add_word(wl, part, cur[pos]);

            int best_g = cur[pos];
            double best_H = cur_H;
            double best_rem = cur_rem;

            int P = (int)cand_pool.size();
            #pragma omp parallel
            {
                int local_g = best_g;
                double local_H = best_H;
                double local_rem = best_rem;
                #pragma omp for schedule(static)
                for (int ci = 0; ci < P; ++ci) {
                    int g = cand_pool[ci];
                    if (disjoint_only) {
                        if (wl.unique_letters[g] < 5) continue;
                        if (wl.letter_mask[g] & others_mask) continue;
                    }
                    bool dup = false;
                    for (int o : others) if (o == g) { dup = true; break; }
                    if (dup) continue;

                    auto [H, rem] = eval_add_word(wl, part, g);
                    if (H > local_H + 1e-11 || (fabs(H - local_H) <= 1e-11 && rem < local_rem - 1e-11)) {
                        local_H = H;
                        local_rem = rem;
                        local_g = g;
                    }
                }
                #pragma omp critical
                {
                    if (local_H > best_H + 1e-11 || (fabs(local_H - best_H) <= 1e-11 && local_rem < best_rem - 1e-11)) {
                        best_H = local_H;
                        best_rem = local_rem;
                        best_g = local_g;
                    }
                }
            }
            if (best_g != cur[pos]) {
                cur[pos] = best_g;
                improved = true;
            }
        }
        if (!improved) break;
    }
    return cur;
}

// Beam search + coordinate ascent for N-word sets
vector<int> find_best_n_set(
    const WordList& wl,
    const vector<SingleStats>& single_stats,
    int N,
    const vector<int>& cand_pool,
    bool disjoint_only,
    int beam_width = 25
) {
    // Seed with top single words from cand_pool
    vector<int> sorted_pool = cand_pool;
    sort(sorted_pool.begin(), sorted_pool.end(), [&](int a, int b) {
        return single_stats[a].entropy > single_stats[b].entropy;
    });

    // If disjoint_only, filter to 5-unique-letter words
    if (disjoint_only) {
        vector<int> filtered;
        for (int g : sorted_pool) if (wl.unique_letters[g] == 5) filtered.push_back(g);
        sorted_pool = filtered;
    }

    struct BeamItem {
        vector<int> words;
        uint32_t mask;
        double H;
        double rem;
    };

    vector<BeamItem> beam;
    int init_k = min((int)sorted_pool.size(), max(beam_width * 2, 40));
    for (int i = 0; i < init_k; ++i) {
        int g = sorted_pool[i];
        beam.push_back({{g}, wl.letter_mask[g], single_stats[g].entropy, single_stats[g].exp_rem});
    }

    // Grow beam from 1 to N
    int expand_limit = disjoint_only ? (int)sorted_pool.size() : min((int)sorted_pool.size(), (N <= 3 ? 2500 : 1200));
    for (int step = 2; step <= N; ++step) {
        vector<BeamItem> next_beam;
        for (const auto& item : beam) {
            auto part = build_partition(wl, item.words);
            // Evaluate top `expand_limit` words in parallel
            struct Cand { int g; double H; double rem; };
            vector<Cand> cands(expand_limit, {-1, -1.0, 1e9});
            #pragma omp parallel for schedule(static)
            for (int ci = 0; ci < expand_limit; ++ci) {
                int g = sorted_pool[ci];
                if (disjoint_only && (wl.letter_mask[g] & item.mask)) continue;
                bool dup = false;
                for (int w : item.words) if (w == g) { dup = true; break; }
                if (dup) continue;
                auto [H, rem] = eval_add_word(wl, part, g);
                cands[ci] = {g, H, rem};
            }
            // Pick top 4 extensions per beam item
            sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& b) {
                if (fabs(a.H - b.H) > 1e-11) return a.H > b.H;
                return a.rem < b.rem;
            });
            int added = 0;
            for (const auto& c : cands) {
                if (c.g < 0) break;
                vector<int> nw = item.words;
                nw.push_back(c.g);
                sort(nw.begin(), nw.end());
                next_beam.push_back({nw, item.mask | wl.letter_mask[c.g], c.H, c.rem});
                if (++added >= 4) break;
            }
        }
        // Deduplicate and keep top beam_width
        sort(next_beam.begin(), next_beam.end(), [](const BeamItem& a, const BeamItem& b) {
            if (fabs(a.H - b.H) > 1e-11) return a.H > b.H;
            return a.rem < b.rem;
        });
        vector<BeamItem> dedup;
        set<vector<int>> seen;
        for (const auto& it : next_beam) {
            if (seen.insert(it.words).second) {
                dedup.push_back(it);
                if ((int)dedup.size() >= beam_width) break;
            }
        }
        beam = move(dedup);
    }

    // Polish top 12 beam candidates with full coordinate ascent over ENTIRE cand_pool!
    vector<int> global_best;
    double global_H = -1.0;
    double global_rem = 1e9;
    int polish_k = min((int)beam.size(), 12);
    for (int i = 0; i < polish_k; ++i) {
        auto opt = optimize_set(wl, beam[i].words, cand_pool, disjoint_only);
        // Evaluate exact H
        auto part = build_partition(wl, vector<int>(opt.begin(), opt.end() - 1));
        auto [H, rem] = eval_add_word(wl, part, opt.back());
        if (H > global_H + 1e-11 || (fabs(H - global_H) <= 1e-11 && rem < global_rem - 1e-11)) {
            global_H = H;
            global_rem = rem;
            global_best = opt;
        }
    }
    return global_best;
}

// Find optimal 5-word strictly disjoint (25-letter!) set using exact bitmask clique search
vector<int> find_best_5_disjoint(const WordList& wl, const vector<SingleStats>& single_stats) {
    // Group 5-unique-letter words by bitmask, keeping the highest-entropy word per anagram mask
    unordered_map<uint32_t, int> best_for_mask;
    for (int g = 0; g < wl.num_guesses; ++g) {
        if (wl.unique_letters[g] != 5) continue;
        uint32_t m = wl.letter_mask[g];
        auto it = best_for_mask.find(m);
        if (it == best_for_mask.end() || single_stats[g].entropy > single_stats[it->second].entropy) {
            best_for_mask[m] = g;
        }
    }

    // Order letters by rarest first (standard Matt Parker / Fred Overflow trick: q, x, j, z, v, ...)
    int letter_freq[26] = {0};
    for (auto& kv : best_for_mask) {
        for (int b = 0; b < 26; ++b) if (kv.first & (1u << b)) letter_freq[b]++;
    }
    vector<int> letter_order(26);
    iota(letter_order.begin(), letter_order.end(), 0);
    sort(letter_order.begin(), letter_order.end(), [&](int a, int b) {
        return letter_freq[a] < letter_freq[b];
    });
    int inv_order[26];
    for (int i = 0; i < 26; ++i) inv_order[letter_order[i]] = i;

    struct MaskWord {
        uint32_t orig_mask;
        uint32_t reordered_mask;
        int word_idx;
    };
    vector<vector<MaskWord>> by_min_bit(26);
    for (auto& kv : best_for_mask) {
        uint32_t rm = 0;
        for (int b = 0; b < 26; ++b) if (kv.first & (1u << b)) rm |= (1u << inv_order[b]);
        int min_b = __builtin_ctz(rm);
        by_min_bit[min_b].push_back({kv.first, rm, kv.second});
    }

    vector<array<int, 5>> solutions;
    array<int, 5> cur;

    auto dfs = [&](auto&& self, int depth, int bit_idx, uint32_t used, bool skipped) -> void {
        if (depth == 5) {
            solutions.push_back(cur);
            return;
        }
        while (bit_idx < 26 && (used & (1u << bit_idx))) bit_idx++;
        if (bit_idx >= 26) return;

        // Branch 1: cover `bit_idx` with a word whose lowest reordered bit is `bit_idx`
        for (const auto& mw : by_min_bit[bit_idx]) {
            if ((mw.reordered_mask & used) == 0) {
                cur[depth] = mw.word_idx;
                self(self, depth + 1, bit_idx + 1, used | mw.reordered_mask, skipped);
            }
        }
        // Branch 2: skip `bit_idx` (allowed at most once since 26 - 25 = 1)
        if (!skipped) {
            self(self, depth, bit_idx + 1, used, true);
        }
    };

    dfs(dfs, 0, 0, 0, false);
    cerr << "Found " << solutions.size() << " 5-word 25-letter disjoint mask cliques!\n";

    // Evaluate all cliques by exact joint entropy (in parallel), then optimize anagram choices within each mask!
    vector<double> scores(solutions.size(), -1.0);
    #pragma omp parallel for schedule(dynamic, 16)
    for (size_t i = 0; i < solutions.size(); ++i) {
        vector<int> s(solutions[i].begin(), solutions[i].end());
        auto part = build_partition(wl, vector<int>(s.begin(), s.begin() + 4));
        auto [H, rem] = eval_add_word(wl, part, s[4]);
        scores[i] = H;
    }

    // Take top 20 cliques and polish each with anagram swaps (same mask, different letter order!)
    vector<size_t> idx(solutions.size());
    iota(idx.begin(), idx.end(), 0);
    partial_sort(idx.begin(), idx.begin() + min((size_t)20, idx.size()), idx.end(),
                 [&](size_t a, size_t b) { return scores[a] > scores[b]; });

    // Map each mask to all its anagram words
    unordered_map<uint32_t, vector<int>> mask_to_words;
    for (int g = 0; g < wl.num_guesses; ++g) {
        if (wl.unique_letters[g] == 5) mask_to_words[wl.letter_mask[g]].push_back(g);
    }

    vector<int> best_5;
    double best_H = -1.0;
    for (size_t k = 0; k < min((size_t)20, idx.size()); ++k) {
        vector<int> s(solutions[idx[k]].begin(), solutions[idx[k]].end());
        // Coordinate ascent over anagrams of each word in the clique
        for (int it = 0; it < 4; ++it) {
            bool chg = false;
            for (int p = 0; p < 5; ++p) {
                vector<int> others;
                for (int j = 0; j < 5; ++j) if (j != p) others.push_back(s[j]);
                auto part = build_partition(wl, others);
                double bH = -1.0;
                int bg = s[p];
                for (int g : mask_to_words[wl.letter_mask[s[p]]]) {
                    auto [H, _] = eval_add_word(wl, part, g);
                    if (H > bH + 1e-11) { bH = H; bg = g; }
                }
                if (bg != s[p]) { s[p] = bg; chg = true; }
            }
            if (!chg) break;
        }
        auto part = build_partition(wl, vector<int>(s.begin(), s.begin() + 4));
        auto [H, _] = eval_add_word(wl, part, s[4]);
        if (H > best_H) { best_H = H; best_5 = s; }
    }
    return best_5;
}

string json_str(const string& s) {
    return "\"" + s + "\"";
}

void write_set_json(ostream& os, const WordList& wl, const SetMetrics& m, const string& label) {
    os << "{\n";
    os << "      \"label\": " << json_str(label) << ",\n";
    os << "      \"words\": [";
    for (size_t i = 0; i < m.words.size(); ++i) {
        if (i) os << ", ";
        os << json_str(wl.guesses[m.words[i]]);
    }
    os << "],\n";
    os << fixed << setprecision(5);
    os << "      \"joint_entropy\": " << m.joint_entropy << ",\n";
    os << "      \"sum_entropy\": " << m.sum_entropy << ",\n";
    os << "      \"redundancy\": " << m.redundancy << ",\n";
    os << "      \"exp_rem\": " << m.exp_rem << ",\n";
    os << "      \"max_bucket\": " << m.max_bucket << ",\n";
    os << "      \"num_buckets\": " << m.num_buckets << ",\n";
    os << "      \"unique_solves\": " << m.unique_solves << ",\n";
    os << "      \"unique_solve_pct\": " << (100.0 * m.unique_solves / wl.num_answers) << ",\n";
    os << "      \"round2_guaranteed\": " << m.round2_guaranteed << ",\n";
    os << "      \"round2_guaranteed_pct\": " << (100.0 * m.round2_guaranteed / wl.num_answers) << ",\n";
    os << "      \"unique_letters\": " << m.unique_letters << ",\n";
    os << "      \"letter_overlap\": " << m.letter_overlap << ",\n";
    os << "      \"avg_rounds\": " << m.avg_rounds << ",\n";
    os << "      \"marginal_gains\": [";
    for (size_t i = 0; i < m.marginal_gains.size(); ++i) {
        if (i) os << ", ";
        os << m.marginal_gains[i];
    }
    os << "],\n";
    os << "      \"pairwise_mi\": [";
    for (size_t i = 0; i < m.pairwise_mi.size(); ++i) {
        if (i) os << ", ";
        os << "[";
        for (size_t j = 0; j < m.pairwise_mi[i].size(); ++j) {
            if (j) os << ", ";
            os << m.pairwise_mi[i][j];
        }
        os << "]";
    }
    os << "],\n";
    os << "      \"worst_bucket_examples\": [";
    for (size_t i = 0; i < m.worst_bucket_examples.size(); ++i) {
        if (i) os << ", ";
        os << json_str(m.worst_bucket_examples[i]);
    }
    os << "]\n    }";
}

int main() {
    cerr << "Loading Wordle lists and precomputing pattern matrix...\n";
    auto wl = load_words("/home/ubuntu/repos/wordle-sim/answers.txt",
                         "/home/ubuntu/repos/wordle-sim/allowed_only.txt");
    cerr << "Loaded " << wl.num_answers << " answers, " << wl.num_guesses << " total guesses.\n";

    // Map word -> idx
    unordered_map<string, int> word_to_idx;
    for (int g = 0; g < wl.num_guesses; ++g) word_to_idx[wl.guesses[g]] = g;

    // 1. Evaluate all single words
    vector<SingleStats> single_stats(wl.num_guesses);
    #pragma omp parallel for schedule(static)
    for (int g = 0; g < wl.num_guesses; ++g) {
        single_stats[g] = eval_single(wl, g);
    }

    vector<int> by_entropy(wl.num_guesses);
    iota(by_entropy.begin(), by_entropy.end(), 0);
    sort(by_entropy.begin(), by_entropy.end(), [&](int a, int b) {
        return single_stats[a].entropy > single_stats[b].entropy;
    });

    cerr << "Top 10 single words by Shannon entropy:\n";
    for (int i = 0; i < 10; ++i) {
        auto& s = single_stats[by_entropy[i]];
        cerr << "  " << (i + 1) << ". " << wl.guesses[s.idx]
             << " H=" << fixed << setprecision(4) << s.entropy
             << " E[|S|]=" << setprecision(2) << s.exp_rem
             << " max=" << s.max_bucket << " ans=" << s.is_answer << "\n";
    }

    // Run full-game simulation for top 25 by entropy + famous benchmark words
    vector<string> notable = {
        "salet", "reast", "crate", "trace", "slate", "crane", "carle", "soare",
        "roate", "raise", "raile", "stare", "tarse", "tares", "lares", "arose",
        "irate", "orate", "saner", "later", "alert", "alter", "adieu", "audio",
        "ouija", "fuzzy", "jazzy", "xylyl", "qajaq"
    };
    set<int> sim_set;
    for (int i = 0; i < 25; ++i) sim_set.insert(by_entropy[i]);
    for (const auto& w : notable) {
        if (word_to_idx.count(w)) sim_set.insert(word_to_idx[w]);
    }
    vector<int> sim_list(sim_set.begin(), sim_set.end());
    cerr << "Running full-game N=1 simulations for " << sim_list.size() << " words...\n";
    map<int, array<int, 8>> guess_dists;
    #pragma omp parallel for schedule(dynamic, 1)
    for (size_t i = 0; i < sim_list.size(); ++i) {
        int g = sim_list[i];
        int dist[8];
        double avg = simulate_single_full_game(wl, g, dist);
        single_stats[g].avg_guesses = avg;
        #pragma omp critical
        {
            array<int, 8> d;
            for (int k = 0; k < 8; ++k) d[k] = dist[k];
            guess_dists[g] = d;
        }
    }

    // Print top 10 by full-game average guesses
    vector<int> by_avg = sim_list;
    sort(by_avg.begin(), by_avg.end(), [&](int a, int b) {
        return single_stats[a].avg_guesses < single_stats[b].avg_guesses;
    });
    cerr << "Top 10 single words by full-game avg guesses:\n";
    for (int i = 0; i < 10; ++i) {
        auto& s = single_stats[by_avg[i]];
        cerr << "  " << (i + 1) << ". " << wl.guesses[s.idx]
             << " avg=" << fixed << setprecision(4) << s.avg_guesses
             << " H=" << s.entropy << " E[|S|]=" << setprecision(2) << s.exp_rem << "\n";
    }

    // 2. Optimize N-player simultaneous sets for N = 2, 3, 4, 5
    vector<int> all_pool(wl.num_guesses);
    iota(all_pool.begin(), all_pool.end(), 0);
    vector<int> ans_pool(wl.num_answers);
    iota(ans_pool.begin(), ans_pool.end(), 0);

    struct NResult {
        int N;
        SetMetrics optimal_all;
        SetMetrics optimal_disjoint;
        SetMetrics optimal_answers;
        SetMetrics naive_top_n;
    };
    vector<NResult> n_results;

    // Also include N=1 as a SetMetrics for unified scaling curve
    SetMetrics n1_best_H = evaluate_set_full(wl, {by_entropy[0]}, single_stats);
    SetMetrics n1_best_avg = evaluate_set_full(wl, {by_avg[0]}, single_stats);

    for (int N = 2; N <= 5; ++N) {
        cerr << "\n=== Optimizing N = " << N << " ===\n";
        auto opt_all = find_best_n_set(wl, single_stats, N, all_pool, false, 30);
        auto m_all = evaluate_set_full(wl, opt_all, single_stats);
        cerr << "  Optimal (all guesses): ";
        for (int w : opt_all) cerr << wl.guesses[w] << " ";
        cerr << "| H=" << fixed << setprecision(4) << m_all.joint_entropy
             << " E[|S|]=" << setprecision(3) << m_all.exp_rem
             << " uniq=" << m_all.unique_solves << "/" << wl.num_answers
             << " letters=" << m_all.unique_letters << " overlap=" << m_all.letter_overlap
             << " r2_guar=" << setprecision(2) << (100.0 * m_all.round2_guaranteed / wl.num_answers) << "%\n";

        vector<int> opt_disj;
        if (N == 5) {
            opt_disj = find_best_5_disjoint(wl, single_stats);
        } else {
            opt_disj = find_best_n_set(wl, single_stats, N, all_pool, true, 30);
        }
        auto m_disj = evaluate_set_full(wl, opt_disj, single_stats);
        cerr << "  Optimal (disjoint):    ";
        for (int w : opt_disj) cerr << wl.guesses[w] << " ";
        cerr << "| H=" << fixed << setprecision(4) << m_disj.joint_entropy
             << " E[|S|]=" << setprecision(3) << m_disj.exp_rem
             << " uniq=" << m_disj.unique_solves << "/" << wl.num_answers
             << " letters=" << m_disj.unique_letters << " overlap=" << m_disj.letter_overlap << "\n";

        auto opt_ans = find_best_n_set(wl, single_stats, N, ans_pool, false, 25);
        auto m_ans = evaluate_set_full(wl, opt_ans, single_stats);
        cerr << "  Optimal (answers only):";
        for (int w : opt_ans) cerr << wl.guesses[w] << " ";
        cerr << "| H=" << fixed << setprecision(4) << m_ans.joint_entropy
             << " E[|S|]=" << setprecision(3) << m_ans.exp_rem
             << " uniq=" << m_ans.unique_solves << "/" << wl.num_answers
             << " letters=" << m_ans.unique_letters << " overlap=" << m_ans.letter_overlap << "\n";

        vector<int> naive(by_entropy.begin(), by_entropy.begin() + N);
        auto m_naive = evaluate_set_full(wl, naive, single_stats);
        cerr << "  Naive top-N:           ";
        for (int w : naive) cerr << wl.guesses[w] << " ";
        cerr << "| H=" << fixed << setprecision(4) << m_naive.joint_entropy
             << " redundancy=" << m_naive.redundancy
             << " E[|S|]=" << setprecision(3) << m_naive.exp_rem
             << " uniq=" << m_naive.unique_solves << "/" << wl.num_answers << "\n";

        n_results.push_back({N, m_all, m_disj, m_ans, m_naive});
    }

    // 3. Compute letter positional frequency matrix across 2,315 answers
    int pos_freq[26][5] = {{0}};
    int word_freq[26] = {0};
    for (const auto& ans : wl.answers) {
        uint32_t seen = 0;
        for (int i = 0; i < 5; ++i) {
            int c = ans[i] - 'a';
            pos_freq[c][i]++;
            seen |= (1u << c);
        }
        for (int c = 0; c < 26; ++c) if (seen & (1u << c)) word_freq[c]++;
    }

    // 4. Write results.json
    ofstream out("/home/ubuntu/repos/wordle-sim/results.json");
    out << "{\n";
    out << "  \"meta\": {\n";
    out << "    \"num_answers\": " << wl.num_answers << ",\n";
    out << "    \"num_guesses\": " << wl.num_guesses << ",\n";
    out << "    \"max_entropy\": " << fixed << setprecision(5) << log2((double)wl.num_answers) << "\n";
    out << "  },\n";

    // Letter frequencies
    out << "  \"letter_stats\": [\n";
    for (int c = 0; c < 26; ++c) {
        char ch = 'a' + c;
        double p = (double)word_freq[c] / wl.num_answers;
        double bin_H = (p > 0 && p < 1) ? -(p * log2(p) + (1 - p) * log2(1 - p)) : 0.0;
        out << "    {\"letter\": \"" << ch << "\", \"word_count\": " << word_freq[c]
            << ", \"word_pct\": " << setprecision(2) << (100.0 * p)
            << ", \"binary_entropy\": " << setprecision(4) << bin_H
            << ", \"pos\": [" << pos_freq[c][0] << "," << pos_freq[c][1] << ","
            << pos_freq[c][2] << "," << pos_freq[c][3] << "," << pos_freq[c][4] << "]}";
        if (c < 25) out << ",";
        out << "\n";
    }
    out << "  ],\n";

    // Single-word table (all simulated words sorted by avg_guesses)
    out << "  \"single_words\": [\n";
    for (size_t i = 0; i < by_avg.size(); ++i) {
        auto& s = single_stats[by_avg[i]];
        auto& d = guess_dists[s.idx];
        out << "    {\"word\": " << json_str(wl.guesses[s.idx])
            << ", \"entropy\": " << setprecision(5) << s.entropy
            << ", \"exp_rem\": " << setprecision(3) << s.exp_rem
            << ", \"max_bucket\": " << s.max_bucket
            << ", \"num_buckets\": " << s.num_buckets
            << ", \"unique_solves\": " << s.unique_solves
            << ", \"is_answer\": " << (s.is_answer ? "true" : "false")
            << ", \"avg_guesses\": " << setprecision(4) << s.avg_guesses
            << ", \"dist\": [" << d[1] << "," << d[2] << "," << d[3] << "," << d[4] << "," << d[5] << "," << d[6] << "," << d[7] << "]}";
        if (i + 1 < by_avg.size()) out << ",";
        out << "\n";
    }
    out << "  ],\n";

    // N=1 summary
    out << "  \"n1_best_entropy\": ";
    write_set_json(out, wl, n1_best_H, "Best 1-Step Entropy (N=1)");
    out << ",\n  \"n1_best_avg\": ";
    write_set_json(out, wl, n1_best_avg, "Best Full-Game Opener (N=1)");
    out << ",\n";

    // N=2..5 results
    out << "  \"multiplayer\": [\n";
    for (size_t i = 0; i < n_results.size(); ++i) {
        const auto& nr = n_results[i];
        out << "    {\n";
        out << "      \"N\": " << nr.N << ",\n";
        out << "      \"optimal_all\": ";
        write_set_json(out, wl, nr.optimal_all, "Optimal (All Valid Guesses)");
        out << ",\n      \"optimal_disjoint\": ";
        write_set_json(out, wl, nr.optimal_disjoint, "Optimal (Zero Letter Overlap)");
        out << ",\n      \"optimal_answers\": ";
        write_set_json(out, wl, nr.optimal_answers, "Optimal (Answers Only)");
        out << ",\n      \"naive_top_n\": ";
        write_set_json(out, wl, nr.naive_top_n, "Naive Top-N Single Openers");
        out << "\n    }";
        if (i + 1 < n_results.size()) out << ",";
        out << "\n";
    }
    out << "  ]\n";
    out << "}\n";
    out.close();
    cerr << "Saved /home/ubuntu/repos/wordle-sim/results.json successfully!\n";
    return 0;
}
