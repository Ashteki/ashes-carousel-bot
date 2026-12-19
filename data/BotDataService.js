const monk = require('monk');
const logger = require('../logger');

class BotDataService {
    constructor() {
        const mongoUrl = process.env.MONGO_URL;
        if (!mongoUrl) {
            logger.error('MONGO_URL is not set');
        }
        const db = monk(mongoUrl);
        db.on('open', () => logger.debug('mongo connection open'));
        db.on('error-opening', (err) => logger.error('mongo connection failed to open:', err));
        db.on('timeout', () => logger.warn('mongo connection timed out'));
        db.on('close', () => logger.debug('mongo connection closed'));

        this.pairings = db.get('pairings');
        this.nameLinks = db.get('namelinks');
    }

    async getLatest(tag) {
        return this.pairings.findOne(
            { "tag": tag },
            {
                sort: { _id: -1 },
                limit: 1
            }
        ).catch((err) => {
            logger.error('Unable to fetch latest pairings for', tag, err);
            throw new Error('Unable to fetch latest pairings ' + tag);
        });
    }

    async getPrevious(tag, amount) {
        return this.pairings.find(
            { "tag": tag },
            {
                sort: { _id: -1 },
                limit: amount
            }
        ).catch((err) => {
            logger.error('Unable to fetch previous pairings for', tag, err);
            throw new Error('Unable to fetch previous pairings ' + tag);
        });
    }

    async saveLatest(tag, pairings) {
        return this.pairings.insert({
            tag: tag,
            datePaired: new Date(),
            pairings: pairings
        }).catch((err) => {
            logger.error('Unable to save pairings for', tag, err);
            throw new Error('Unable to save pairings ' + tag);
        });
    }

    delete(id) {
        return this.decks.remove({ _id: id });
    }

    async getNameLinkByAshtekiName(ashtekiName) {
        return this.nameLinks.findOne(
            { "ashtekiName": ashtekiName },
            {
                sort: { _id: -1 },
                limit: 1
            }
        ).catch((err) => {
            logger.error('Unable to get namelinks', err);
            throw new Error('Unable to get namelinks ' + ashtekiName);
        });
    }

    async getNameLinkByDiscordName(discordName) {
        return this.nameLinks.findOne(
            { "discordName": discordName },
            {
                sort: { _id: -1 },
                limit: 1
            }
        ).catch((err) => {
            logger.error('Unable to get namelinks', err);
            throw new Error('Unable to get namelinks ' + discordName);
        });
    }

    async insertNameLink(discordName, ashtekiName) {
        this.nameLinks.insert({
            discordName: discordName,
            ashtekiName: ashtekiName
        })
    }

    async updateNameLink(discordName, ashtekiName) {
        return this.nameLinks.update({ discordName: discordName }, { $set: { ashtekiName: ashtekiName } }).catch((err) => {
            logger.error('Error setting name link', err);
            throw new Error('Error setting name link');
        });
    }

}

module.exports = BotDataService;
