/**
 * Adds the players' Discord user ids to pairings made from their display names, as names can change:
 * player1Id and player2Id, with none for a bye. Members who share a display name get an id each.
 *
 * @param {Array<{player1: string, player2: string, id: string}>} pairings from NamePairer
 * @param {Array<{id: string, displayName: string}>} members the members who were paired
 */
function addPlayerIds(pairings, members) {
    const idsByName = new Map();
    for (const { id, displayName } of members) {
        idsByName.set(displayName, [...(idsByName.get(displayName) || []), id]);
    }
    const takeId = (name) => idsByName.get(name)?.shift();

    return pairings.map((pairing) => {
        const player1Id = takeId(pairing.player1);
        const player2Id = takeId(pairing.player2);
        return {
            ...pairing,
            ...(player1Id && { player1Id }),
            ...(player2Id && { player2Id })
        };
    });
}

module.exports = addPlayerIds;
