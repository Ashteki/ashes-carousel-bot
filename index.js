require('dotenv').config(); //initialize dotenv
const { Client, GatewayIntentBits, Partials, Events, EmbedBuilder } = require('discord.js');
const AshesLive = require('./algo/asheslive');
const Carousel = require('./algo/carousel');
const Forge = require('./algo/forge');
const NamePairer = require('./algo/NamePairer');
const addPlayerIds = require('./algo/addPlayerIds');
const Validator = require('./algo/validator');
const BotDataService = require('./data/BotDataService');
const AshtekiService = require('./data/AshtekiService');
const TextExporter = require('./export/textexporter');
const util = require('./util');
const AshesLiveHelper = require('./algo/AshesLiveHelper');
const logger = require('./logger');
const axios = require('axios');

process.on('unhandledRejection', (reason) => logger.error('unhandled promise rejection:', reason));
process.on('uncaughtException', (err) => {
    logger.error('uncaught exception:', err);
    process.exit(1);
});


let carousel = new Carousel();
const client = new Client({
    intents: [
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.GuildMembers
    ],
    partials: [Partials.Message, Partials.Channel]
});

client.on('ready', () => {
    logger.info(`Logged in as ${client.user.tag}!`);
    logPublicIp();
    BotDataService.checkConnection();
});

// Logs the outbound public IP (the address MongoDB Atlas sees) to help with Network Access allowlisting.
async function logPublicIp() {
    try {
        const res = await axios.get('https://api.ipify.org', { timeout: 5000 });
        logger.info(`public IP: ${res.data}`);
    } catch (err) {
        logger.warn('unable to determine public IP:', err.message);
    }
}
client.on(Events.Error, (err) => logger.error('discord client error:', err));
client.on(Events.Warn, (info) => logger.warn('discord client warning:', info));

client.on(Events.MessageCreate, async msg => {
    if (!msg.author?.bot && !msg.content) {
        // Empty content from a human usually means the Message Content intent is not enabled for the bot
        logger.info(`message with empty content from ${msg.author?.tag} in #${msg.channel?.name} (partial: ${msg.partial})`);
    }
    if (msg.content[0] !== '!') {
        const regex = /\[[\w\s]+\]/;
        let cardSearch = msg.content.match(regex);
        if (cardSearch) {
            await doCardLookup(cardSearch, msg);
        }
        return;
    }

    const parts = msg.content.split(' ');
    let command = null;
    if (parts.length > 0 && parts[0].length > 0) {
        command = parts[0].slice(1).toLocaleLowerCase();
    }
    logger.info(`command received: '${msg.content}' from ${msg.author?.tag} in #${msg.channel?.name} (guild: ${msg.guild?.name})`);

    if (parts[0] === '!c') {
        await doCardLookup(msg.content.substring(3), msg);
        return;
    }

    // only response if carousel is requested
    if (['!carousel', '!car'].includes(parts[0])) {
        doCarouselResponse(parts, msg);
        return;
    }

    if (parts[0] === '!rando') {
        const caro = carousel.getCarousel();
        const diceString = caro.dice.map((dObj) => dObj.text).join('');
        const deckText = new TextExporter().export(new Forge().createDeck(caro.pb.stub, diceString));
        msg.reply(deckText);
    }

    if (parts[0] === '!coaloff') {
        const caro = carousel.getCoalOff();
        const diceString = caro.dice.map((dObj) => dObj.text).join('');
        const deck = new Forge().createDeck(caro.pb.stub, diceString, { maxCardCount: 1, noExtras: true });
        const deckText = new TextExporter().export(deck);
        msg.reply(deckText);
    }

    if (parts[0] === '!link') {
        // update a user's ashteki name
        const ashtekiName = parts[1];
        if (!ashtekiName) {
            const myNameLink = await getMyNameLink(msg.member.displayName);
            if (myNameLink) {
                msg.channel.send(`Your discord name is linked to ${myNameLink.ashtekiName}`);
            } else {
                msg.channel.send(`Your discord name is not linked`);
            }
            return;
        }
        // 1. check if ashteki name is in use
        doLinkAction(ashtekiName, msg);
        return;
    }

    if (parts[0] === '!lfg') {
        const lfgRole = msg.guild.roles.cache.find(r => r.name === 'lfg');
        if (!lfgRole) {
            msg.channel.send('no lfg role found');
        }

        if (parts[1] === 'list') {
            const members = lfgRole.members;
            logger.debug(`lfg list: ${members.size} members`);
            const memberNames = members.sort((a, b) => a.displayName.toLowerCase() < b.displayName.toLowerCase() ? -1 : 1)
                .map(m => m.displayName);
            const listEmbed = new EmbedBuilder()
                .setTitle(`Players who are lfg (${memberNames.length}):`)
                .setDescription(memberNames.join('\n'));

            msg.channel.send({ embeds: [listEmbed] });
        }

        if (parts.length === 1 || (parts.length === 2 && parts[1] === 'on')) {
            msg.member.roles.add(lfgRole);
            msg.channel.send(msg.member.displayName + ' added to the @lfg role');
        }
        if ((parts.length === 2 && parts[1] === 'off')) {
            msg.member.roles.remove(lfgRole);
            msg.channel.send(msg.member.displayName + ' lfg off');
        }
    }
    const roleNames = {
        ffl: 'first-five-league',
        phx: 'phoenix-league'
    }

    // check for role command
    if (Object.keys(roleNames).includes(command)) {
        let discordRole = msg.guild.roles.cache.find(r => r.name === roleNames[command]);
        if (!discordRole) {
            logger.warn(`[${command}] role '${roleNames[command]}' not found in guild cache (${msg.guild?.roles.cache.size} roles cached)`);
            msg.channel.send('role not found: ' + command);
            return;
        }

        if (parts.length > 1) {
            const action = parts[1];
            logger.info(`[${command}] action '${action}' (role '${discordRole.name}' found)`);

            if (action === 'list') {
                const memberNames = discordRole.members.sort((a, b) => a.displayName.toLowerCase() < b.displayName.toLowerCase() ? -1 : 1)
                    .map(m => m.displayName);
                const listEmbed = new EmbedBuilder()
                    .setTitle(`Players in the league (${memberNames.length}):`)
                    .setDescription(memberNames.join('\n'));

                msg.channel.send({ embeds: [listEmbed] });
            }

            if (action === 'pair') {
                const ctx = `[pair ${command}]`;
                logger.info(ctx, `requested by ${msg.author?.tag} in #${msg.channel?.name} (guild: ${msg.guild?.name})`);
                try {
                    const dataService = new BotDataService();
                    const previousTen = await dataService.getPrevious(command, 10);
                    logger.info(ctx, `loaded ${previousTen?.length ?? 0} previous pairing rounds`);
                    logger.debug(ctx, 'previous round dates:', (previousTen || []).map(p => p.datePaired));

                    const memberNames = discordRole.members.sort((a, b) => a.displayName.toLowerCase() < b.displayName.toLowerCase() ? -1 : 1)
                        .map(m => m.displayName);
                    logger.info(ctx, `role '${discordRole.name}' has ${memberNames.length} cached members (guild cache: ${msg.guild.members.cache.size}, guild total: ${msg.guild.memberCount})`);
                    logger.debug(ctx, 'members:', memberNames);

                    const pairer = new NamePairer();
                    const pairs = addPlayerIds(
                        pairer.pair(memberNames, previousTen),
                        discordRole.members.map(m => ({ id: m.id, displayName: m.displayName }))
                    );
                    logger.info(ctx, `pairer returned ${pairs?.length ?? 0} pairs`);
                    logger.debug(ctx, 'pairs:', pairs);

                    if (pairs?.length) {
                        await dataService.saveLatest(command, pairs);
                        logger.info(ctx, 'saved pairings');

                        const listEmbed = new EmbedBuilder()
                            .setTitle('Random pairings:')
                            .setDescription(pairs.map((p, i) => `${i + 1}. ${p.player1} vs ${p.player2}`).join('\n'));

                        await msg.channel.send({ embeds: [listEmbed] });
                        logger.info(ctx, 'pairings posted');
                    } else {
                        logger.warn(ctx, `no pairs produced from ${memberNames.length} members`);
                        msg.channel.send('unable to pair: null pairing returned from pairer');
                    }
                } catch (e) {
                    logger.error(ctx, 'failed:', e);
                    msg.channel.send('unable to pair due to error: ' + e.message).catch(err => logger.error(ctx, 'could not send error message:', err));
                }
            }

            if (action === 'latest') {
                const ctx = `[latest ${command}]`;
                logger.info(ctx, `requested by ${msg.author?.tag} in #${msg.channel?.name} (guild: ${msg.guild?.name})`);
                try {
                    const dataService = new BotDataService();
                    logger.info(ctx, 'fetching latest pairings from db');
                    const started = Date.now();
                    // If the db never answers (e.g. connection blocked), say so instead of staying silent
                    const slowTimer = setTimeout(() => logger.warn(ctx, `db query still pending after ${Date.now() - started}ms`), 10000);
                    let latest;
                    try {
                        latest = await dataService.getLatest(command);
                    } finally {
                        clearTimeout(slowTimer);
                    }
                    logger.info(ctx, `db returned in ${Date.now() - started}ms: ${latest ? `round from ${latest.datePaired} with ${latest.pairings?.length ?? 'no'} pairings` : 'no document'}`);

                    if (!latest) {
                        await msg.channel.send('no pairings found for ' + command);
                        logger.info(ctx, 'posted not-found message');
                        return;
                    }

                    const description = latest.datePaired + '\n' + latest.pairings.map((p, i) => `${i + 1}. ${p.player1} vs ${p.player2}`).join('\n');
                    logger.debug(ctx, `embed description length: ${description.length}`);
                    const listEmbed = new EmbedBuilder()
                        .setTitle(command + ' latest:')
                        .setDescription(description);

                    await msg.channel.send({ embeds: [listEmbed] });
                    logger.info(ctx, 'latest pairings posted');
                } catch (e) {
                    logger.error(ctx, 'failed:', e);

                    msg.channel.send('unable to get latest due to error: ' + e.message).catch(err => logger.error(ctx, 'could not send error message:', err));
                }
            }

            if (action === 'previous') {
                try {
                    const dataService = new BotDataService();
                    const latestTwo = await dataService.getPrevious(command, 2);
                    logger.info(`[previous ${command}] db returned ${latestTwo.length} rounds`);

                    if (latestTwo.length === 2) {
                        const latest = latestTwo[1];

                        const listEmbed = new EmbedBuilder()
                            .setTitle(command + ' previous:')
                            .setDescription(latest.datePaired + '\n' + latest.pairings.map((p, i) => `${i + 1}. ${p.player1} vs ${p.player2}`).join('\n'));

                        msg.channel.send({ embeds: [listEmbed] });
                    } else {
                        msg.channel.send('not found');
                    }
                } catch (e) {
                    logger.error(`${command} ${action} failed:`, e);

                    msg.channel.send('unable to get previous due to error: ' + e.message).catch(err => logger.error('could not send error message:', err));
                }
            }

            if (action === 'join') {
                const reason = await new AshtekiService().reasonNotToJoin(command, msg.author.id);
                if (reason) {
                    msg.reply(reason);
                    return;
                }
                msg.member.roles.add(discordRole);
                msg.channel.send(msg.member.displayName + ' joined ' + roleNames[command] + '!');
            }
            if (action === 'drop') {
                msg.member.roles.remove(discordRole);
                msg.channel.send(msg.member.displayName + ' left ' + roleNames[command]);
            }
        }
    }

    if (['!trinity', '!tri'].includes(parts[0])) {
        const deckUrl = parts[1];
        try {

            let deckResponse = await getAshesLiveDeck(deckUrl);

            let newDeck = new AshesLive().parseAshesLiveDeckResponse('user', deckResponse);
            const res = new Validator().validateTrinityDeck(newDeck)
            let header = newDeck.name + ' is ';
            header += !res.valid ? 'not ' : '';
            header += 'valid for trinity format:\n'
            let message = 'Master Set: ';
            message += res.core ? 'Yes\n' : 'No\n';
            message += 'Deluxe: ' + res.deluxe.join(', ') + '\n';
            message += `Packs (${res.packs.length}): ` + res.packs.join(', ') + '\n';
            const listEmbed = new EmbedBuilder()
                .setTitle(header)
                .setDescription(message);

            msg.channel.send({ embeds: [listEmbed] });
        } catch (err) {
            msg.channel.send("error: " + err.message);
        }
    }

    if (['!catspill', '!cat'].includes(parts[0])) {
        const deckUrl = parts[1];
        try {
            let deckResponse = await getAshesLiveDeck(deckUrl);

            let newDeck = new AshesLive().parseAshesLiveDeckResponse('user', deckResponse);
            const res = new Validator().validateCatSpill(newDeck)
            let header = newDeck.name + '\n *is ';
            header += !res.valid ? 'not* ' : '*';
            header += 'valid for cat spill format:\n'
            let message = `**Banned:**: (${res.banned.length})\n ` + res.banned.join('\n ') + '\n';
            message += `**Partials**: (${res.partial.length})\n `
            res.partial.forEach(p => {
                message += `${p.id} - ${p.count}\n`;
            });
            const listEmbed = new EmbedBuilder()
                .setTitle(header)
                .setDescription(message);

            msg.channel.send({ embeds: [listEmbed] });
        } catch (err) {
            msg.channel.send("error: " + err.message);
        }
    }

    if (['!heroic2', '!rrp'].includes(parts[0])) {
        const deckUrl = parts[1];
        try {
            let deckResponse = await getAshesLiveDeck(deckUrl);

            let newDeck = new AshesLive().parseAshesLiveDeckResponse('user', deckResponse);
            const res = new Validator().validateRedRainsHeroicLevel2(newDeck)
            let header = newDeck.name + '\n*is ';
            header += !res.valid ? 'NOT* ' : '* ';
            header += 'valid for RR Heroic L2 format:\n'
            let message = `**Pb Precon:**: ${res.pbPrecon?.name || 'NO MATCH!'}\n `;
            message += `**Channel Magic**: ${res.channelMagic}\n `;
            message += `**Card Counts**:\n `;
            res.precons
                .sort((a, b) => a.count > b.count ? -1 : 1)
                .forEach(p => {
                    message += `${p.name}: ${p.count}\n`;
                });
            const listEmbed = new EmbedBuilder()
                .setTitle(header)
                .setDescription(message);

            msg.channel.send({ embeds: [listEmbed] });
        } catch (err) {
            msg.channel.send("error: " + err.message);
        }
    }

    // Random number generator, with optional bounds
    if (parts[0] === '!pick') {
        // Default boundaries if they don't specify are a coin flip between players
        let lowerBound = 1;
        let upperBound = 2;
        if (parts.length === 1 || parts.length === 2) {
            upperBound = parseInt(parts[1], 10);
        } else if (parts.length === 3) {
            lowerBound = parseInt(parts[1], 10);
            upperBound = parseInt(parts[2], 10);
        }
        const randomNumber = Math.floor(Math.random() * (upperBound - lowerBound + 1) + lowerBound);
        msg.reply(`I pick: **${randomNumber}**!`);
    }
});

async function getAshesLiveDeck(deckUrl) {
    let deckResponse;
    const regex = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/;
    let uuid = deckUrl.match(regex);
    try {
        let response = await util.httpRequest(`https://api.ashes.live/v2/decks/shared/${uuid}`);

        if (response[0] === '<') {
            logger.error(`Deck failed to download: ${uuid}`, response);

            throw new Error('Invalid response from api. Please try again later.');
        }

        deckResponse = JSON.parse(response);
    } catch (error) {
        logger.error(`Unable to get deck ${uuid}`, error);

        throw new Error('Invalid response from Api. Please try again later.');
    }

    if (!deckResponse || !deckResponse.cards) {
        throw new Error('Invalid response from Api. Please try again later.');
    }
    return deckResponse;
}

async function doCardLookup(searchText, msg) {
    const ashesLiveHelper = new AshesLiveHelper;
    const cardDetails = await ashesLiveHelper.findCard(searchText);
    if (cardDetails?.imageUrl) {
        const listEmbed = new EmbedBuilder()
            .setTitle(cardDetails.name)
            .setURL(cardDetails.url)
            .setImage(cardDetails.imageUrl);

        msg.channel.send({ embeds: [listEmbed] });

        // msg.channel.send(cardDetails.imageUrl);
    }
}

function doCarouselResponse(parts, msg) {
    if (parts.length === 1) {
        // single nameless carousel return
        msg.reply(carousel.getCarouselEntry());
    }
    else {
        // bulk request
        let reply = '';
        for (let i = 1; i < parts.length; i++) {
            const part = parts[i];
            reply += part + ': ' + carousel.getCarouselEntry() + '\n';
            if (reply.length > 1950) {
                msg.reply(reply);
                reply = '';
            }
        }
        msg.reply(reply);
    }
}

async function getMyNameLink(name) {
    const dataService = new BotDataService();
    return await dataService.getNameLinkByDiscordName(name);
}

async function doLinkAction(ashtekiName, msg) {
    const dataService = new BotDataService();
    const targetNameLink = await dataService.getNameLinkByAshtekiName(ashtekiName);
    if (targetNameLink) {
        msg.channel.send(`Ashteki name ${ashtekiName} is already linked to ${targetNameLink.discordName}`);
    } else {
        const myNameLink = await dataService.getNameLinkByDiscordName(msg.member.displayName);
        if (myNameLink) {
            await dataService.updateNameLink(msg.member.displayName, ashtekiName);
            msg.channel.send(`Your discord name is now linked to ${ashtekiName}`);
        } else {
            await dataService.insertNameLink(msg.member.displayName, ashtekiName);
            msg.channel.send(`Added link: ${ashtekiName} to ${msg.member.displayName}`);
        }
    }
}


//make sure this line is the last line
client.login(process.env.CLIENT_TOKEN); //login bot using token
