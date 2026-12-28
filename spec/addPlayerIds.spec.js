const addPlayerIds = require('../algo/addPlayerIds');
const NamePairer = require('../algo/NamePairer');

describe('addPlayerIds', function () {
    it('gives each player of a round their own id', function () {
        const members = ['alan', 'brian', 'clive', 'daniel', 'emily'].map((displayName, i) => ({
            id: `10${i}`,
            displayName
        }));
        const idOf = Object.fromEntries(members.map((m) => [m.displayName, m.id]));

        const pairs = addPlayerIds(new NamePairer().pair(members.map((m) => m.displayName)), members);

        expect(pairs.length).toBe(3);
        pairs.forEach((p) => {
            expect(p.id).toBeDefined();
            expect(p.player1Id).toBe(idOf[p.player1]);
            expect(p.player2Id).toBe(idOf[p.player2]);
        });
    });

    it('leaves out the id of a bye', function () {
        const pairs = addPlayerIds(
            [{ player1: 'alan', player2: 'BYE', id: 'x' }],
            [{ id: '100', displayName: 'alan' }]
        );
        expect(pairs).toEqual([{ player1: 'alan', player2: 'BYE', id: 'x', player1Id: '100' }]);
    });

    it('gives members with the same name different ids', function () {
        const [pair] = addPlayerIds(
            [{ player1: 'sam', player2: 'sam', id: 'x' }],
            [{ id: '100', displayName: 'sam' }, { id: '101', displayName: 'sam' }]
        );
        expect([pair.player1Id, pair.player2Id]).toEqual(['100', '101']);
    });
});
