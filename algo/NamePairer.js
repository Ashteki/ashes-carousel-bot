const uuid = require('uuid');

const BYE = 'BYE';

/**
 * Pairs players while avoiding rematches.
 *
 * Every pair of players gets a penalty based on how recently and how often
 * they have met in previous rounds (most recent round = heaviest penalty).
 * The pairer searches for the pairing with the lowest total penalty using
 * random restarts followed by local improvement (swapping players between
 * pairs). Byes are treated as an opponent called "BYE", so the same player
 * is also unlikely to get the bye repeatedly.
 */
class NamePairer {

    constructor({ restarts = 200 } = {}) {
        this.restarts = restarts;
    }

    /**
     * @param {string[]} names players to pair
     * @param {Array<{datePaired: Date|string, pairings: Array<{player1: string, player2: string}>}>} previousPairings
     *        previous rounds, in any order
     */
    pair(names, previousPairings = []) {
        if (!names || !names.length) {
            return [];
        }

        const players = [...names];
        if (players.length % 2 === 1) {
            players.push(BYE);
        }

        const penalties = this.buildPenalties(previousPairings);
        const penalty = (a, b) => penalties.get(this.key(a, b)) || 0;

        let best = null;
        for (let i = 0; i < this.restarts; i++) {
            const candidate = this.improve(this.randomPairing(players), penalty);
            if (!best || candidate.score < best.score) {
                best = candidate;
                if (best.score === 0) {
                    break; // can't do better than no rematches at all
                }
            }
        }

        return this.toOutput(best.pairs);
    }

    /**
     * Penalty for each pair that has met before. A meeting in the most recent
     * round costs the most, older meetings cost less, and repeated meetings
     * add up. The weight is quadratic so that the search will strongly prefer
     * an old rematch over a recent one.
     */
    buildPenalties(previousPairings) {
        const rounds = [...(previousPairings || [])]
            .filter(r => r && Array.isArray(r.pairings))
            .sort((a, b) => this.time(b) - this.time(a)); // most recent first

        const penalties = new Map();
        const total = rounds.length;
        rounds.forEach((round, age) => {
            const weight = Math.pow(total - age, 2);
            for (const p of round.pairings) {
                if (!p || !p.player1 || !p.player2) {
                    continue;
                }
                const key = this.key(p.player1, p.player2);
                penalties.set(key, (penalties.get(key) || 0) + weight);
            }
        });
        return penalties;
    }

    time(round) {
        const t = new Date(round.datePaired).getTime();
        return isNaN(t) ? 0 : t;
    }

    key(a, b) {
        return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    }

    randomPairing(players) {
        const shuffled = this.shuffle([...players]);
        const pairs = [];
        for (let i = 0; i < shuffled.length; i += 2) {
            pairs.push([shuffled[i], shuffled[i + 1]]);
        }
        return pairs;
    }

    /**
     * Hill-climb: for every two pairs (a,b) and (c,d), try re-pairing them as
     * (a,c)(b,d) or (a,d)(b,c) and keep any change that lowers the penalty.
     * Repeat until no swap helps.
     */
    improve(pairs, penalty) {
        const scores = pairs.map(([a, b]) => penalty(a, b));
        let improved = true;
        while (improved) {
            improved = false;
            for (let i = 0; i < pairs.length; i++) {
                for (let j = i + 1; j < pairs.length; j++) {
                    const [a, b] = pairs[i];
                    const [c, d] = pairs[j];
                    const current = scores[i] + scores[j];

                    const ac = penalty(a, c), bd = penalty(b, d);
                    const ad = penalty(a, d), bc = penalty(b, c);

                    if (ac + bd < current && ac + bd <= ad + bc) {
                        pairs[i] = [a, c]; pairs[j] = [b, d];
                        scores[i] = ac; scores[j] = bd;
                        improved = true;
                    } else if (ad + bc < current) {
                        pairs[i] = [a, d]; pairs[j] = [b, c];
                        scores[i] = ad; scores[j] = bc;
                        improved = true;
                    }
                }
            }
        }
        return { pairs, score: scores.reduce((s, x) => s + x, 0) };
    }

    toOutput(pairs) {
        return this.shuffle(pairs).map(([a, b]) => {
            // keep the bye as player2, otherwise random order
            let [player1, player2] = Math.random() < 0.5 ? [a, b] : [b, a];
            if (player1 === BYE) {
                [player1, player2] = [player2, player1];
            }
            return { player1, player2, id: uuid.v1() };
        });
    }

    shuffle(array) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    }
}

module.exports = NamePairer;
