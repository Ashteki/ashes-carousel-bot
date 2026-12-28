const axios = require('axios');
const logger = require('../logger');

// Asks the Ashteki lobby about the league players. ASHTEKI_SECRET is its DISCORD_LOBBY_SECRET.
class AshtekiService {
    constructor({ url = process.env.ASHTEKI_URL, secret = process.env.ASHTEKI_SECRET } = {}, http = axios) {
        this.url = (url || 'https://ashteki.com').replace(/\/+$/, '');
        this.secret = secret;
        this.http = http;
    }

    async isLinked(discordId) {
        const res = await this.http.get(`${this.url}/api/discord/accounts/${encodeURIComponent(discordId)}`, {
            headers: { Authorization: `Bearer ${this.secret}` },
            timeout: 10000
        });
        if (typeof res.data?.linked !== 'boolean') {
            throw new Error('unexpected answer');
        }
        return res.data.linked;
    }

    /**
     * What to tell a member who has to do something before they can join a league, or undefined if
     * they can. Without a secret nothing is checked.
     */
    async reasonNotToJoin(tag, discordId) {
        if (!this.secret) {
            return undefined;
        }
        try {
            if (await this.isLinked(discordId)) {
                return undefined;
            }
        } catch (err) {
            // only the message, as the error holds the request with its secret
            logger.error('could not ask Ashteki whether a member is linked:', err.message);
            return 'Ashteki could not be reached. Please try again shortly.';
        }
        return `League players link their Discord account to Ashteki. Log in and press Join here: ${this.url}/leagues/${tag}`;
    }
}

module.exports = AshtekiService;
