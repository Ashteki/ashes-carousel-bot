const AshtekiService = require('../data/AshtekiService');

describe('AshtekiService', function () {
    beforeEach(function () {
        this.http = { get: jasmine.createSpy('get').and.resolveTo({ data: { linked: true } }) };
        this.service = new AshtekiService({ url: 'https://ashteki.test/', secret: 's' }, this.http);
    });

    it('lets a linked member join', async function () {
        expect(await this.service.reasonNotToJoin('phx', '42')).toBeUndefined();
        const [url, { headers }] = this.http.get.calls.mostRecent().args;
        expect(url).toBe('https://ashteki.test/api/discord/accounts/42');
        expect(headers.Authorization).toBe('Bearer s');
    });

    it('sends others to the league page', async function () {
        this.http.get.and.resolveTo({ data: { linked: false } });
        expect(await this.service.reasonNotToJoin('ffl', '42')).toContain('https://ashteki.test/leagues/ffl');
    });

    it('asks to try again when there is no clear answer', async function () {
        this.http.get.and.resolveTo({ data: '<html>' });
        expect(await this.service.reasonNotToJoin('phx', '42')).toContain('try again');
        this.http.get.and.rejectWith(new Error('down'));
        expect(await this.service.reasonNotToJoin('phx', '42')).toContain('try again');
    });

    it('checks nothing without a secret', async function () {
        const service = new AshtekiService({ secret: '' }, this.http);
        expect(await service.reasonNotToJoin('phx', '42')).toBeUndefined();
        expect(this.http.get).not.toHaveBeenCalled();
    });
});
