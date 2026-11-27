import { expect } from "chai"
import { JSDOM } from "jsdom"

import { getLETargetCfg, getLEOptions } from '../src/le-config.js';

import { getLErecTypes }
    from "../src/le-xref-parser.js"

import { processLinks }
    from "../src/le-link-processor.js"


describe("external link types", () => {

    const options = Object.assign(getLEOptions() , {
        I18N: {},
        openInNewTab: true,
        baseurl: "https://example.org/tree/main",
        tree: "main",
        urlmode: "pretty"
    })
    const cfg = getLETargetCfg(options, getLErecTypes);

    const linkCases = [
        //expected: "about:blank" if it fails
        {
            key: "wp",
            param: "de/Webtrees",
            expected: "de.wikipedia.org"
        },
        {
            key: "wp",
            param: "Domain-missing",
            expected: "about:blank"
        },
        {
            key: "wp",
            param: "en/Topic/Subpage",
            expected: "en.wikipedia.org"
        },
        {
            key: "wp",
            param: "de/curid:1234",
            expected: "de.wikipedia.org/wiki/?curid=1234"
        },
        {
            key: "wp",
            param: "de/Webtrees|curid:1234",
            expected: "de.wikipedia.org/wiki/?curid=1234"
        },
        {
            key: "wp",
            param: "de/curid:1234|oldid:999",
            expected: "de.wikipedia.org/wiki/?curid=1234&oldid=999"
        },
        {
            key: "wp",
            param: "de/diff:111.222",
            expected: "de.wikipedia.org/wiki/?diff=111%7C222"
        },
        {
            key: "wp",
            param: "de/curid:abc",
            expected: "about:blank"
        },

        {
            key: "ofb",
            param: "dornbirn/BDDBBFB7531C4A2EB0F56852BDD7720F8697A5",
            expected: "ofb.genealogy.net/famreport.php?ofb="
        },        
        {
            key: "ofb",
            param: "dornbirn-missing-second-param",
            expected: "about:blank"
        },
        {
            key: "ofb",
            param: "dornbirn/too-many/params",
            expected: "about:blank"
        },

        {
            key: "gw",
            param: "Berlin",
            expected: "wiki.genealogy.net"
        },
        {
            key: "gw",
            param: "curid:1234",
            expected: "wiki.genealogy.net/?curid=1234"
        },
        {
            key: "gw",
            param: "Berlin|oldid:999",
            expected: "wiki.genealogy.net/?oldid=999"
        },
        {
            key: "gw",
            param: "curid:abc",
            expected: "about:blank"
        },

        {
            key: "gov",
            param: "BUDGENJO40NG",
            expected: "gov.genealogy.net"
        },

        {
            key: "gedbas",
            param: "1051362866",
            expected: "https://gedbas.genealogy.net/person/show/"
        },
        {
            key: "gedbas",
            param: "56789/136049f257c96e34430aec053fa0fbce865c",
            expected: "https://gedbas.genealogy.net/person/uid/"
        },
        {
            key: "gedbas",
            param: "b43cd5ad-695c-4e1f-9c9d-25918d292256",
            expected: "https://gedbas.genealogy.net/uid/"
        },
        {
            key: "gedbas",
            param: "123/456/789", // too many slashes
            expected: "about:blank"
        },
        {
            key: "gedbas",
            param: "wrongchars", // wrong characters
            expected: "about:blank"
        },

        {
            key: "ewp",
            param: "I100",
            expected: "westpreussen.de/tngeinwohner/getperson.php"
        },

        {
            key: "osm",
            param: "17/53.619095/10.037395",
            expected: "www.openstreetmap.org/#map"
        },
        {
            key: "osm",
            param: "17/53.619095/10.037395/!",
            expected: "www.openstreetmap.org/?mlat=53.619095&mlon=10.037395#map"
        },
        {
            key: "osm",
            param: "17/53.619095",
            expected: "about:blank"
        },
        {
            key: "osm",
            param: "13/50.09906/8.04660/?relation=403139",
            expected: "www.openstreetmap.org/?relation=403139#map"
        },

        {
            key: "wit",
            param: "Smith-123",
            expected: "www.wikitree.com"
        },

        {
            key: "vl",
            param: "123456789",
            expected: "https://des.genealogy.net/search/uuid/"
        },   
        
    ]

    linkCases.forEach(testcase => {
        it(`${testcase.expected === "about:blank" ? 'fail' : 'link'} ${testcase.key}=${testcase.param}`, () => {

            const dom = new JSDOM(`
        <body>
          <a id="link"
             href="#@${testcase.key}=${testcase.param}">
             link
          </a>
        </body>`)

            const document = dom.window.document

            processLinks(document, cfg, options)

            const link =
                document.querySelector("#link")

            //console.log(link.href)
                expect(link.href)
                .to.contain(testcase.expected)

        })

    })

})


describe("external link title / aria-label (id access)", () => {

    const options = Object.assign(getLEOptions(), {
        I18N: {},
        openInNewTab: true,
        baseurl: "https://example.org/tree/main",
        tree: "main",
        urlmode: "pretty"
    })
    const cfg = getLETargetCfg(options, getLErecTypes);

    const render = href => {
        const dom = new JSDOM(`<body><a id="link" href="${href}">link</a></body>`)
        processLinks(dom.window.document, cfg, options)
        return dom.window.document.querySelector("#link")
    }

    it("wp title+curid keeps the title as label", () => {
        const link = render("#@wp=de/Webtrees|curid:1234")
        expect(link.getAttribute("aria-label")).to.equal("Wikipedia - Webtrees (de)")
    })

    it("wp curid only labels with the id", () => {
        const link = render("#@wp=de/curid:1234")
        expect(link.getAttribute("aria-label")).to.equal("Wikipedia - curid=1234 (de)")
    })

    it("wp legacy title unchanged", () => {
        const link = render("#@wp=de/Webtrees")
        expect(link.getAttribute("aria-label")).to.equal("Wikipedia - Webtrees (de)")
    })

    it("gw title+oldid keeps the title as label", () => {
        const link = render("#@gw=Berlin|oldid:999")
        expect(link.getAttribute("aria-label")).to.equal("GenWiki - Berlin")
    })

    it("gw curid only labels with the id", () => {
        const link = render("#@gw=curid:1234")
        expect(link.getAttribute("aria-label")).to.equal("GenWiki - curid=1234")
    })

    it("gw legacy title unchanged", () => {
        const link = render("#@gw=Berlin")
        expect(link.getAttribute("aria-label")).to.equal("GenWiki - Berlin")
    })

})


describe("link target render order", () => {

    const options = Object.assign(getLEOptions(), {
        I18N: {},
        openInNewTab: true,
        baseurl: "https://example.org/tree/main",
        tree: "main",
        urlmode: "pretty"
    })
    const cfg = getLETargetCfg(options, getLErecTypes);

    const OFB = "dornbirn/BDDBBFB7531C4A2EB0F56852BDD7720F8697A5";

    // the base #link is always filled with the FIRST rendered target
    const firstRendered = (href, targetOrder) => {
        const opts = Object.assign({}, options, { targetOrder });
        const dom = new JSDOM(`<body><a id="link" href="${href}">link</a></body>`)
        processLinks(dom.window.document, cfg, opts)
        return dom.window.document.querySelector("#link")
    }

    it("default order: wp renders before ofb (core order)", () => {
        const base = firstRendered(`#@wp=de/Article&amp;ofb=${OFB}`, [])
        expect(base.getAttribute("href")).to.contain("wikipedia.org")
    })

    it("configured order: ofb before wp", () => {
        const base = firstRendered(`#@wp=de/Article&amp;ofb=${OFB}`, ["ofb"])
        expect(base.getAttribute("href")).to.contain("ofb.genealogy.net")
    })

    it("wt is always rendered first, regardless of configured order", () => {
        const base = firstRendered("#@wp=de/Article&amp;wt=n@I123@", ["wp"])
        expect(base.classList.contains("icon-wt-xref")).to.equal(true)
    })

    it("missing targetOrder falls back to core order", () => {
        const base = firstRendered(`#@wp=de/Article&amp;ofb=${OFB}`, undefined)
        expect(base.getAttribute("href")).to.contain("wikipedia.org")
    })

    it("unknown keys in targetOrder are ignored", () => {
        const base = firstRendered(`#@wp=de/Article&amp;ofb=${OFB}`, ["nope", "ofb"])
        expect(base.getAttribute("href")).to.contain("ofb.genealogy.net")
    })

})