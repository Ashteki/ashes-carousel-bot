const NamePairer = require("../algo/NamePairer");

const key = (a, b) => [a, b].sort().join('|');

// runs `rounds` rounds, feeding the last `historySize` rounds back in like index.js does
function simulate(pairer, names, rounds, historySize = 10) {
    const history = [];
    const start = Date.now() - rounds * 7 * 24 * 3600 * 1000;
    for (let r = 0; r < rounds; r++) {
        const previous = history.slice(-historySize).reverse(); // most recent first, as from the db
        const pairs = pairer.pair(names, previous);
        history.push({ datePaired: new Date(start + r * 7 * 24 * 3600 * 1000), pairings: pairs });
    }
    return history;
}

describe("Pairing tests", function () {
    const pairer = new NamePairer();
    const names = ['alan', 'brian', 'clive', 'daniel', 'emily', 'felix'];

    it("even entries without history", function () {
        const pairs = pairer.pair(names);
        expect(pairs.length).toBe(3);
        const seen = pairs.flatMap(p => [p.player1, p.player2]).sort();
        expect(seen).toEqual([...names].sort());
        pairs.forEach(p => expect(p.id).toBeDefined());
    });

    it("odd entries get exactly one bye, always as player2", function () {
        const pairs = pairer.pair(names.slice(0, 5));
        expect(pairs.length).toBe(3);
        const byes = pairs.filter(p => p.player1 === 'BYE' || p.player2 === 'BYE');
        expect(byes.length).toBe(1);
        expect(byes[0].player2).toBe('BYE');
    });

    it("empty input returns no pairs", function () {
        expect(pairer.pair([])).toEqual([]);
    });

    it("avoids rematching daniel with felix", function () {
        const previous = [{
            datePaired: new Date(),
            pairings: [{ player1: 'daniel', player2: 'felix' }]
        }];

        for (let i = 0; i < 50; i++) {
            const pairs = pairer.pair(names, previous);
            expect(pairs.some(p => key(p.player1, p.player2) === key('daniel', 'felix'))).toBe(false);
        }
    });

    it("prefers an old rematch over a recent one", function () {
        // 4 players, every possible pairing has a rematch: choose the oldest one
        const four = ['a', 'b', 'c', 'd'];
        const previous = [
            { datePaired: new Date('2024-01-15'), pairings: [{ player1: 'a', player2: 'b' }, { player1: 'c', player2: 'd' }] },
            { datePaired: new Date('2024-01-08'), pairings: [{ player1: 'a', player2: 'c' }, { player1: 'b', player2: 'd' }] },
            { datePaired: new Date('2024-01-01'), pairings: [{ player1: 'a', player2: 'd' }, { player1: 'b', player2: 'c' }] },
        ];
        for (let i = 0; i < 20; i++) {
            const pairs = pairer.pair(four, previous).map(p => key(p.player1, p.player2)).sort();
            expect(pairs).toEqual([key('a', 'd'), key('b', 'c')]);
        }
    });

    it("almost never rematches over a full cycle (8 players, 7 rounds)", function () {
        // Pairing greedily one round at a time can occasionally paint itself into a
        // corner near the end of a full cycle, so allow up to one round of late rematches,
        // but never one with an opponent from the last 3 rounds.
        const eight = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        for (let run = 0; run < 20; run++) {
            const history = simulate(pairer, eight, 7);
            let rematches = 0;
            history.forEach((round, r) => {
                const all = new Set(history.slice(0, r).flatMap(h => h.pairings.map(p => key(p.player1, p.player2))));
                const recent = new Set(history.slice(Math.max(0, r - 3), r).flatMap(h => h.pairings.map(p => key(p.player1, p.player2))));
                round.pairings.forEach(p => {
                    const k = key(p.player1, p.player2);
                    if (all.has(k)) rematches++;
                    expect(recent.has(k)).withContext(`recent rematch ${k} in round ${r}`).toBe(false);
                });
            });
            expect(rematches).toBeLessThanOrEqual(4);
        }
    });

    it("spreads byes across players with an odd field", function () {
        const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
        const history = simulate(pairer, seven, 7);
        const byes = history.map(r => r.pairings.find(p => p.player2 === 'BYE').player1);
        expect(new Set(byes).size).toBe(7);
    });

    it("larger league has no rematches within the history window", function () {
        const league = Array.from({ length: 24 }, (_, i) => `player${i}`);
        const history = simulate(pairer, league, 10);
        const seen = new Set();
        history.forEach(round => round.pairings.forEach(p => {
            const k = key(p.player1, p.player2);
            expect(seen.has(k)).withContext(`rematch ${k}`).toBe(false);
            seen.add(k);
        }));
    });
});
