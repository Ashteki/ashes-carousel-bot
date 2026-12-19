const { MongoClient } = require('mongodb');
const logger = require('../logger');

// One client for the whole process: the driver pools connections and connects on first use.
let client = null;

function getClient() {
    if (!client) {
        const mongoUrl = process.env.MONGO_URL;
        if (!mongoUrl) {
            throw new Error('MONGO_URL is not set');
        }
        // fail queries after 10s instead of the 30s default when the server can't be reached
        client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 10000 });
        client.on('topologyClosed', () => logger.debug('mongo connection closed'));
    }
    return client;
}

class BotDataService {
    constructor() {
        // the database name comes from the connection string's path
        const db = getClient().db();

        this.pairings = db.collection('pairings');
        this.nameLinks = db.collection('namelinks');
    }

    // Connects and pings the server, so connection problems show up in the log at startup.
    static async checkConnection() {
        const driverVersion = require('mongodb/package.json').version;
        logger.info(`mongodb driver version ${driverVersion}`);
        if (parseInt(driverVersion, 10) < 6) {
            logger.error(`mongodb driver ${driverVersion} is installed but 6.x is required: run npm install`);
        }
        try {
            await getClient().db().command({ ping: 1 });
            logger.info('mongo connection ok');
        } catch (err) {
            logger.error('mongo connection failed:', err);
        }
    }

    async getLatest(tag) {
        return this.pairings.findOne({ tag: tag }, { sort: { _id: -1 } }).catch((err) => {
            logger.error('Unable to fetch latest pairings for', tag, err);
            throw new Error('Unable to fetch latest pairings ' + tag);
        });
    }

    async getPrevious(tag, amount) {
        let cursor = this.pairings.find({ tag: tag }).sort({ _id: -1 });
        if (amount) {
            cursor = cursor.limit(amount);
        }
        return cursor.toArray().catch((err) => {
            logger.error('Unable to fetch previous pairings for', tag, err);
            throw new Error('Unable to fetch previous pairings ' + tag);
        });
    }

    async saveLatest(tag, pairings) {
        return this.pairings.insertOne({
            tag: tag,
            datePaired: new Date(),
            pairings: pairings
        }).catch((err) => {
            logger.error('Unable to save pairings for', tag, err);
            throw new Error('Unable to save pairings ' + tag);
        });
    }

    async getNameLinkByAshtekiName(ashtekiName) {
        return this.nameLinks.findOne({ ashtekiName: ashtekiName }, { sort: { _id: -1 } }).catch((err) => {
            logger.error('Unable to get namelinks', err);
            throw new Error('Unable to get namelinks ' + ashtekiName);
        });
    }

    async getNameLinkByDiscordName(discordName) {
        return this.nameLinks.findOne({ discordName: discordName }, { sort: { _id: -1 } }).catch((err) => {
            logger.error('Unable to get namelinks', err);
            throw new Error('Unable to get namelinks ' + discordName);
        });
    }

    async insertNameLink(discordName, ashtekiName) {
        return this.nameLinks.insertOne({
            discordName: discordName,
            ashtekiName: ashtekiName
        }).catch((err) => {
            logger.error('Error inserting name link', err);
            throw new Error('Error inserting name link');
        });
    }

    async updateNameLink(discordName, ashtekiName) {
        // monk's update() only changed the first match, so updateOne keeps the same behaviour
        return this.nameLinks.updateOne({ discordName: discordName }, { $set: { ashtekiName: ashtekiName } }).catch((err) => {
            logger.error('Error setting name link', err);
            throw new Error('Error setting name link');
        });
    }
}

module.exports = BotDataService;
