#include <algorithm>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <omp.h>
#include <string>
#include <vector>

using namespace std;

inline uint8_t compute_pattern(const string& guess, const string& target) {
    uint8_t res[5] = {0, 0, 0, 0, 0};
    uint8_t rem[26] = {0};
    for (int i = 0; i < 5; ++i) {
        if (guess[i] == target[i]) res[i] = 2;
        else rem[target[i] - 'a']++;
    }
    for (int i = 0; i < 5; ++i) {
        if (res[i] == 0) {
            int c = guess[i] - 'a';
            if (rem[c] > 0) { res[i] = 1; rem[c]--; }
        }
    }
    return res[0] + res[1]*3 + res[2]*9 + res[3]*27 + res[4]*81;
}

int main() {
    vector<string> answers;
    ifstream f("/home/ubuntu/repos/wordle-sim/answers.txt");
    string s;
    while (f >> s) if (s.size() == 5) answers.push_back(s);
    int A = (int)answers.size();

    vector<uint8_t> pat((size_t)A * A);
    vector<uint32_t> mask(A, 0);
    vector<double> H1(A, 0.0);

    #pragma omp parallel for schedule(static)
    for (int g = 0; g < A; ++g) {
        uint32_t m = 0;
        for (char c : answers[g]) m |= (1u << (c - 'a'));
        mask[g] = m;
        int cnt[243] = {0};
        uint8_t* row = &pat[(size_t)g * A];
        for (int a = 0; a < A; ++a) {
            uint8_t p = compute_pattern(answers[g], answers[a]);
            row[a] = p;
            cnt[p]++;
        }
        double h = 0.0, invA = 1.0 / A;
        for (int p = 0; p < 243; ++p) {
            if (cnt[p]) {
                double pr = cnt[p] * invA;
                h -= pr * log2(pr);
            }
        }
        H1[g] = h;
    }

    // Filter candidates: 5 unique letters and strong solo entropy (>= 5.05 bits)
    vector<int> cands;
    for (int g = 0; g < A; ++g) {
        if (__builtin_popcount(mask[g]) == 5 && H1[g] >= 5.05) {
            cands.push_back(g);
        }
    }
    cerr << "Strong 5-unique-letter valid answers (H >= 5.05): " << cands.size() << "\n";

    struct PairRes {
        int i, j;
        double H_joint, H_i, H_j, diff, exp_rem;
        int uniq;
    };
    vector<PairRes> results;

    #pragma omp parallel
    {
        vector<PairRes> local;
        uint32_t keys[2315];
        #pragma omp for schedule(dynamic, 8)
        for (size_t ci = 0; ci < cands.size(); ++ci) {
            int i = cands[ci];
            const uint8_t* ri = &pat[(size_t)i * A];
            for (size_t cj = ci + 1; cj < cands.size(); ++cj) {
                int j = cands[cj];
                if (mask[i] & mask[j]) continue; // strictly disjoint!
                double diff = fabs(H1[i] - H1[j]);
                if (diff > 0.08) continue; // equally good solo!

                const uint8_t* rj = &pat[(size_t)j * A];
                for (int a = 0; a < A; ++a) keys[a] = ((uint32_t)ri[a] << 8) | rj[a];
                sort(keys, keys + A);

                double H = 0.0, sq = 0.0, invA = 1.0 / A;
                int uniq = 0;
                int k = 0;
                while (k < A) {
                    int l = k + 1;
                    while (l < A && keys[l] == keys[k]) l++;
                    int c = l - k;
                    if (c == 1) uniq++;
                    double pr = c * invA;
                    H -= pr * log2(pr);
                    sq += (double)c * c;
                    k = l;
                }
                if (H >= 9.25) {
                    local.push_back({i, j, H, H1[i], H1[j], diff, sq * invA, uniq});
                }
            }
        }
        #pragma omp critical
        results.insert(results.end(), local.begin(), local.end());
    }

    sort(results.begin(), results.end(), [](const PairRes& a, const PairRes& b) {
        return a.H_joint > b.H_joint;
    });

    cout << "Top 60 balanced, zero-overlap, valid-answer 2-player pairs (|H1 - H2| <= 0.12, both H >= 5.05):\n";
    cout << left << setw(4) << "#" << setw(15) << "Pair"
         << right << setw(9) << "Joint H" << setw(9) << "H(w1)" << setw(9) << "H(w2)"
         << setw(8) << "|dH|" << setw(8) << "E[|S|]" << setw(8) << "Uniq" << "\n";
    for (size_t k = 0; k < min((size_t)60, results.size()); ++k) {
        const auto& r = results[k];
        cout << left << setw(4) << (k + 1)
             << setw(15) << (answers[r.i] + " + " + answers[r.j])
             << right << fixed << setprecision(4)
             << setw(9) << r.H_joint << setw(9) << r.H_i << setw(9) << r.H_j
             << setw(8) << r.diff << setprecision(2) << setw(8) << r.exp_rem
             << setw(8) << r.uniq << "\n";
    }
    return 0;
}
