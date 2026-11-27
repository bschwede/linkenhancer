import { expect } from 'chai'
import { buildLinkMenu } from '../src/le-link-menu.js'

describe('buildLinkMenu', () => {

    const targetCfg = {
        wt: { name: 'webtrees cross-ref', help: [{ n: 'wt-help1', e: 'n@XREF@' }] },
        wp: { name: 'Wikipedia', help: [
            { n: 'wp-help1', e: 'de/Webtrees' },
            { n: 'wp-help2', e: 'en/Webtrees' },
            { n: 'wp-help3', e: 'other-subdomain/Webtrees' }
        ] },
        ofb: { name: 'Online Local heritage book', help: [{ n: 'ofb-help1', e: 'dornbirn/UID' }] },
        gw: { name: 'GenWiki - $ID', url: 'https://x' }
    }

    it('carries the full help array (e + n) and uses the first as example/desc', () => {
        const wp = buildLinkMenu(targetCfg, {}).find(m => m.key === 'wp')
        expect(wp.example).to.equal('de/Webtrees')
        expect(wp.desc).to.equal('wp-help1')
        expect(wp.help).to.deep.equal([
            { e: 'de/Webtrees', n: 'wp-help1' },
            { e: 'en/Webtrees', n: 'wp-help2' },
            { e: 'other-subdomain/Webtrees', n: 'wp-help3' }
        ])
    })

    it('a target without help yields an empty help array', () => {
        const gw = buildLinkMenu(targetCfg, {}).find(m => m.key === 'gw')
        expect(gw.help).to.deep.equal([])
        expect(gw.example).to.equal('')
    })

    it('flags wt and attaches the record-type list', () => {
        const rectypes = { i: 'Individual', f: 'Family' }
        const wt = buildLinkMenu(targetCfg, rectypes).find(m => m.key === 'wt')
        expect(wt.isWt).to.equal(true)
        expect(wt.recTypes).to.deep.equal(rectypes)
        const wp = buildLinkMenu(targetCfg, rectypes).find(m => m.key === 'wp')
        expect(wp.isWt).to.equal(false)
        expect(wp.recTypes).to.equal(null)
    })
})
