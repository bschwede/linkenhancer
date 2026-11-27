import { expect } from 'chai'
import sinon from 'sinon'
import { JSDOM } from 'jsdom'

import {
    normalizeId, buildWtValue, buildEnhancedHref, buildPlainHref, splitLinkDest, buildImageHref,
    parseLinkSelection, parseEnhancedHref, parseWtValue, parseImageSelection, parseImageHref
} from '../src/mde-ref-builders.js'
import { openRefDialog, swapTree } from '../src/mde-ref-dialog.js'

describe('mde-ref-builders', () => {

    it('normalizeId strips @-wrapping and whitespace (idempotent for bare ids)', () => {
        expect(normalizeId('@REF@')).to.equal('REF')
        expect(normalizeId('@@REF@@')).to.equal('REF')
        expect(normalizeId('  REF  ')).to.equal('REF')
        expect(normalizeId('REF')).to.equal('REF')
        expect(normalizeId('')).to.equal('')
    })

    it('buildWtValue builds [type]@XREF@[tree][+dia]', () => {
        expect(buildWtValue({ letter: '', xref: 'INDI1' })).to.equal('@INDI1@')
        expect(buildWtValue({ letter: 'i', xref: 'INDI1' })).to.equal('i@INDI1@')
        expect(buildWtValue({ letter: '', xref: '@INDI1@' })).to.equal('@INDI1@')
        expect(buildWtValue({ letter: '', xref: 'INDI1', newtree: 'ot' })).to.equal('@INDI1@ot')
        expect(buildWtValue({ letter: 'i', xref: 'INDI1', newtree: 'ot', dia: true })).to.equal('i@INDI1@ot+dia')
    })

    it('buildEnhancedHref joins key=value pairs (no trailing delimiter)', () => {
        expect(buildEnhancedHref([{ key: 'wt', value: '@INDI1@' }])).to.equal('#@wt=@INDI1@')
        expect(buildEnhancedHref([{ key: 'wt', value: 'i@A@' }, { key: 'gw', value: 'Page' }])).to.equal('#@wt=i@A@&gw=Page')
    })

    it('buildPlainHref trims and appends a title', () => {
        expect(buildPlainHref('  https://example.org  ')).to.equal('https://example.org')
        expect(buildPlainHref('https://example.org', 'My title')).to.equal('https://example.org "My title"')
    })

    it('splitLinkDest separates a trailing title', () => {
        expect(splitLinkDest('https://x.org')).to.deep.equal({ url: 'https://x.org', title: '' })
        expect(splitLinkDest('https://x.org "T"')).to.deep.equal({ url: 'https://x.org', title: 'T' })
        expect(splitLinkDest("https://x.org 'T'")).to.deep.equal({ url: 'https://x.org', title: 'T' })
        expect(splitLinkDest('https://x.org (T)')).to.deep.equal({ url: 'https://x.org', title: 'T' })
    })

    it('buildImageHref media + public + std + w/h/cname', () => {
        expect(buildImageHref({ kind: 'media', xref: 'M1' })).to.equal('#@id=@M1@')
        expect(buildImageHref({ kind: 'media', xref: '@M1@', w: '100', h: '50' })).to.equal('#@id=@M1@&w=100&h=50')
        expect(buildImageHref({ kind: 'media', xref: 'M1', cname: 'a b' })).to.equal('#@id=@M1@&cname=a%20b')
        expect(buildImageHref({ kind: 'public', relpath: 'img/x.jpg' })).to.equal('#@public=img/x.jpg')
        expect(buildImageHref({ kind: 'std', url: 'https://x.org/a.jpg' })).to.equal('https://x.org/a.jpg')
    })

    it('buildImageHref/parseImageHref carry the image index (img, 1-based; 1 omitted)', () => {
        expect(buildImageHref({ kind: 'media', xref: 'M1' })).to.equal('#@id=@M1@')
        expect(buildImageHref({ kind: 'media', xref: 'M1', img: '1' })).to.equal('#@id=@M1@')
        expect(buildImageHref({ kind: 'media', xref: 'M1', img: '2' })).to.equal('#@id=@M1@&img=2')
        expect(buildImageHref({ kind: 'media', xref: 'M1', img: 3 })).to.equal('#@id=@M1@&img=3')
        expect(buildImageHref({ kind: 'media', xref: 'M1', img: '2', w: '100' })).to.equal('#@id=@M1@&img=2&w=100')
        expect(buildImageHref({ kind: 'public', relpath: 'a.jpg', img: '2' })).to.equal('#@public=a.jpg')
        expect(parseImageHref('#@id=@M1@&img=2')).to.include({ kind: 'media', xref: 'M1', img: '2' })
        expect(parseImageHref('#@id=@M1@')).to.include({ img: '' })
    })

    it('parseLinkSelection + parseEnhancedHref round-trip', () => {
        const sel = parseLinkSelection('[Mein Link](#@wt=i@X@&gw=Page)')
        expect(sel).to.deep.equal({ text: 'Mein Link', href: '#@wt=i@X@&gw=Page' })
        expect(parseEnhancedHref(sel.href)).to.deep.equal([{ key: 'wt', value: 'i@X@' }, { key: 'gw', value: 'Page' }])
        expect(parseEnhancedHref('https://example.org')).to.equal(null)
    })

    it('parseWtValue decomposes the (decoded) wt value', () => {
        expect(parseWtValue('@X@')).to.include({ type: '', xref: 'X', newtree: '', dia: false })
        expect(parseWtValue('i@X@ot dia')).to.include({ type: 'i', xref: 'X', newtree: 'ot', dia: true })
    })

    it('parseImageSelection + parseImageHref round-trip', () => {
        const sel = parseImageSelection('![alt](#@id=@M1@&w=100 "title")')
        expect(sel).to.deep.equal({ alt: 'alt', url: '#@id=@M1@&w=100', title: 'title' })
        expect(parseImageHref(sel.url)).to.include({ kind: 'media', xref: 'M1', w: '100' })
        expect(parseImageHref('#@id=@M1@')).to.include({ kind: 'media', xref: 'M1', url: '' })
        expect(parseImageHref('https://x.org/a.jpg')).to.include({ kind: 'std', url: 'https://x.org/a.jpg' })
    })
})

describe('swapTree', () => {
    it('pretty mode: swaps the /tree/<name> path segment', () => {
        expect(swapTree('/tree/Home/le-record-list', 'Home', 'Away', 'pretty')).to.equal('/tree/Away/le-record-list')
    })

    it('default mode: swaps the %2F-encoded tree segment in the route query param', () => {
        expect(swapTree('/index.php?route=%2Ftree%2FHome%2Fle-record-list', 'Home', 'Away', 'default'))
            .to.equal('/index.php?route=%2Ftree%2FAway%2Fle-record-list')
    })

    it('same tree is a no-op (both modes)', () => {
        expect(swapTree('/tree/Home/le-record-list', 'Home', 'Home', 'pretty')).to.equal('/tree/Home/le-record-list')
        expect(swapTree('/index.php?route=%2Ftree%2FHome%2Fle-record-list', 'Home', 'Home', 'default'))
            .to.equal('/index.php?route=%2Ftree%2FHome%2Fle-record-list')
    })

    it('empty/missing target or url is a no-op', () => {
        expect(swapTree('/tree/Home/le-record-list', 'Home', '', 'pretty')).to.equal('/tree/Home/le-record-list')
        expect(swapTree('', 'Home', 'Away', 'pretty')).to.equal('')
    })

    it('defaults to pretty mode when urlmode is omitted', () => {
        expect(swapTree('/tree/Home/le-record-list', 'Home', 'Away')).to.equal('/tree/Away/le-record-list')
    })
})

describe('openRefDialog', () => {

    let dom
    let document
    let window

    beforeEach(() => {
        dom = new JSDOM(`<body><div id="ed" contenteditable="true"></div></body>`, { pretendToBeVisual: true })
        window = dom.window
        document = window.document
    })

    const makeEditor = () => ({
        e: document.getElementById('ed'),
        lines: ['', ''],
        getSelection: sinon.stub().returns({ row: 0, col: 0 }),
        paste: sinon.stub()
    })

    // mirror the real i18n-mixin (a method reading `this.I18N`) so a lost `this`
    // binding (e.g. extracting `cfg.i18n` bare) is caught by the tests.
    // uidActive is enabled so the reference placeholder is the "XREF / UID" form
    // (the source uses one shared "Reference (%s)" term for both link + image).
    const makeCfg = () => {
        const cfg = { I18N: {}, uidActive: true }
        cfg.i18n = function (id) {
            return this.I18N[id] !== undefined ? this.I18N[id] : id
        }
        return cfg
    }

    it('link dialog: builds an enhanced wt link on OK and closes', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        expect(dialog).to.not.equal(null)

        dialog.querySelector('input[placeholder="Link text"]').value = 'Mein Link'
        dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = 'INDI1'
        dialog.querySelector('.btn-primary').click()

        expect(editor.paste.calledOnce).to.equal(true)
        expect(editor.paste.firstCall.args[0]).to.equal('[Mein Link](#@wt=@INDI1@)')
        expect(document.querySelector('.wt-ref-dialog')).to.equal(null)
    })

    it('link dialog: tree input is an unbound datalist of the site trees, unknown values amber-flagged', () => {
        const editor = makeEditor()
        const cfg = makeCfg()
        cfg.trees = [{ name: 'Home', title: 'Home' }, { name: 'Away', title: 'Away' }]
        openRefDialog({ document, editor, cfg, kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')

        const dl = dialog.querySelector('datalist#wt-tree-list')
        expect(dl).to.not.equal(null)
        expect([...dl.querySelectorAll('option')].map(o => o.value)).to.deep.equal(['Home', 'Away'])

        const tree = dialog.querySelector('input[placeholder="Tree"]')
        expect(tree).to.not.equal(null)
        expect(tree.getAttribute('list')).to.equal('wt-tree-list')
        expect(tree.type).to.equal('text') // stays a free-text input (unbound)

        tree.value = 'Away'; tree.dispatchEvent(new window.Event('input'))
        expect(tree.classList.contains('wt-tree-unresolved')).to.equal(false) // known tree

        tree.value = 'External'; tree.dispatchEvent(new window.Event('input'))
        expect(tree.classList.contains('wt-tree-unresolved')).to.equal(true) // out-of-list -> amber, still allowed

        tree.value = ''; tree.dispatchEvent(new window.Event('input'))
        expect(tree.classList.contains('wt-tree-unresolved')).to.equal(false) // empty -> neutral
    })

    it('cancel: restores the caret to its pre-dialog position (no insert)', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['a', 'bc'],
            getSelection: sinon.stub().returns({ row: 1, col: 1 }),
            setSelection: sinon.stub(),
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        dialog.querySelector('.btn-secondary').click() // Cancel

        expect(editor.paste.called).to.equal(false)
        expect(editor.setSelection.calledOnce).to.equal(true)
        expect(editor.setSelection.firstCall.args).to.deep.equal([{ row: 1, col: 1 }, { row: 1, col: 1 }])
        expect(document.querySelector('.wt-ref-dialog')).to.equal(null)
    })

    it('OK with a valid insert: leaves the caret where the paste put it (no restore)', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['a'],
            getSelection: sinon.stub().returns({ row: 0, col: 0 }),
            setSelection: sinon.stub(),
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        dialog.querySelector('input[placeholder="Link text"]').value = 'Mein Link'
        dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = 'INDI1'
        dialog.querySelector('.btn-primary').click() // OK

        expect(editor.paste.calledOnce).to.equal(true)
        expect(editor.setSelection.called).to.equal(false)
    })

    it('locks the host (editor modal) scroll while open and restores it on close', () => {
        // webtrees 2.3: the editor modal is the scroll container behind the
        // fixed backdrop - it must be locked while the reference dialog is open
        const modal = document.createElement('div')
        modal.className = 'modal'
        modal.style.overflow = 'auto'
        const ed = document.getElementById('ed')
        modal.appendChild(ed)
        document.body.appendChild(modal)
        const editor = { e: ed, lines: [''], getSelection: () => ({ row: 0, col: 0 }), paste: sinon.stub() }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        expect(modal.style.overflow).to.equal('hidden')
        document.querySelector('.wt-ref-dialog .btn-secondary').click() // cancel
        expect(modal.style.overflow).to.equal('auto')
    })

    it('link dialog: normalizes a pasted @REF@ on blur', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const xref = document.querySelector('.wt-ref-dialog input[placeholder="Reference (XREF / UID)"]')
        xref.value = '@INDI1@'
        xref.dispatchEvent(new window.Event('blur'))
        expect(xref.value).to.equal('INDI1')
    })

    it('link dialog: pre-fills from a selected existing link', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['[Old](#@wt=i@X@)'],
            getSelection: anchor => (anchor ? { row: 0, col: 0 } : { row: 0, col: 16 }),
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        expect(dialog.querySelector('input[placeholder="Link text"]').value).to.equal('Old')
        expect(dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value).to.equal('X')
    })

    it('image dialog: builds a media image on OK', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        dialog.querySelector('input[placeholder="Alt text"]').value = 'Foto'
        dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = 'M1'
        dialog.querySelector('.btn-primary').click()
        expect(editor.paste.firstCall.args[0]).to.equal('![Foto](#@id=@M1@)')
    })

    it('image dialog: writes the image index (img=N) into a media image', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        dialog.querySelector('input[placeholder="Alt text"]').value = 'Foto'
        dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = 'M1'
        dialog.querySelector('input[placeholder="Image #"]').value = '2'
        dialog.querySelector('.btn-primary').click()
        expect(editor.paste.firstCall.args[0]).to.equal('![Foto](#@id=@M1@&img=2)')
    })

    it('image dialog: pre-fills the image index when editing an existing &img=N image', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['![Alt](#@id=@M1@&img=3)'],
            getSelection: () => ({ row: 0, col: 6 }),
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        expect(dialog.querySelector('input[placeholder="Image #"]').value).to.equal('3')
    })

    it('cancels on Escape without pasting and removes the dialog', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        expect(editor.paste.called).to.equal(false)
        expect(document.querySelector('.wt-ref-dialog')).to.equal(null)
    })

    it("mounts into the editor's own modal when the editor is in one", () => {
        const dom2 = new JSDOM(`<body><div class="modal show"><div id="ed2" contenteditable="true"></div></div></body>`, { pretendToBeVisual: true })
        const doc = dom2.window.document
        const editor = {
            e: doc.getElementById('ed2'),
            lines: ['', ''],
            getSelection: sinon.stub().returns({ row: 0, col: 0 }),
            paste: sinon.stub()
        }
        openRefDialog({ document: doc, editor, cfg: makeCfg(), kind: 'link' })
        expect(doc.querySelector('.wt-ref-dialog').parentElement.classList.contains('modal')).to.equal(true)
    })

    it('mounts into body when the editor is not in a modal', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        expect(document.querySelector('.wt-ref-dialog').parentElement).to.equal(document.body)
    })

    it('pre-fills when the caret is placed inside an existing link (no selection)', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['foo [Old](#@wt=i@X@) bar'],
            getSelection: () => ({ row: 0, col: 12 }), // caret inside "[Old](#@wt=i@X@)"
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        expect(dialog.querySelector('input[placeholder="Link text"]').value).to.equal('Old')
        expect(dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value).to.equal('X')
    })

    it('hides the whole media/public field (label + input) on a type switch', () => {
        openRefDialog({ document, editor: makeEditor(), cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        const mediaField = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').closest('.wt-ref-ident').parentElement
        const pubField = dialog.querySelector('input[placeholder="Relative path"]').parentElement
        expect(mediaField.hidden).to.equal(false)
        expect(pubField.hidden).to.equal(true)
        const pubRadio = dialog.querySelector('input[name="imgkind"][value="public"]')
        pubRadio.checked = true
        pubRadio.dispatchEvent(new window.Event('change'))
        expect(mediaField.hidden).to.equal(true)
        expect(pubField.hidden).to.equal(false)
    })

    it("checking the diagram link forces the record type to 'i' (individual)", () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        const typeSel = dialog.querySelector('.wt-ref-row > select') // wt record-type select (not the UID select inside the ident block)
        const diaChk = dialog.querySelector('input[type="checkbox"]')
        dialog.querySelector('input[placeholder="Link text"]').value = 'P'
        dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = 'INDI1'
        typeSel.value = 'f'
        typeSel.dispatchEvent(new window.Event('change'))
        diaChk.checked = true
        diaChk.dispatchEvent(new window.Event('change'))
        expect(typeSel.value).to.equal('i')
        dialog.querySelector('.btn-primary').click()
        expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=i@INDI1@+dia)')
    })

    it('image dialog: builds a standard (plain URL) image on OK', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        dialog.querySelector('input[placeholder="Alt text"]').value = 'Foto'
        const stdRadio = dialog.querySelector('input[name="imgkind"][value="std"]')
        stdRadio.checked = true
        stdRadio.dispatchEvent(new window.Event('change'))
        dialog.querySelector('input[placeholder="https://…"]').value = 'https://x.org/a.jpg'
        dialog.querySelector('.btn-primary').click()
        expect(editor.paste.firstCall.args[0]).to.equal('![Foto](https://x.org/a.jpg)')
    })

    it('link dialog: a plain URL carries a title', () => {
        const editor = makeEditor()
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        const plainRadio = dialog.querySelector('input[name="refmode"][value="plain"]')
        plainRadio.checked = true
        plainRadio.dispatchEvent(new window.Event('change'))
        dialog.querySelector('input[placeholder="Link text"]').value = 'T'
        dialog.querySelector('input[placeholder="https://…"]').value = 'https://x.org'
        dialog.querySelector('.wt-ref-plain input[placeholder="Title"]').value = 'Mein Titel'
        dialog.querySelector('.btn-primary').click()
        expect(editor.paste.firstCall.args[0]).to.equal('[T](https://x.org "Mein Titel")')
    })

    it('auto-switches to the image dialog when the caret is on an image (command was insert-link)', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['![Alt](#@id=@M1@)'],
            getSelection: () => ({ row: 0, col: 6 }), // caret inside the image
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')
        expect(dialog.querySelector('input[name="imgkind"][value="media"]')).to.not.equal(null)
        expect(dialog.querySelector('input[placeholder="Alt text"]').value).to.equal('Alt')
        expect(dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value).to.equal('M1')
    })

    it('auto-switches to the link dialog when the caret is on a link (command was insert-image)', () => {
        const editor = {
            e: document.getElementById('ed'),
            lines: ['[Old](#@wt=i@X@)'],
            getSelection: () => ({ row: 0, col: 4 }), // caret inside the link
            paste: sinon.stub()
        }
        openRefDialog({ document, editor, cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        expect(dialog.querySelector('input[name="refmode"][value="enh"]')).to.not.equal(null)
        expect(dialog.querySelector('input[placeholder="Link text"]').value).to.equal('Old')
        expect(dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value).to.equal('X')
    })

    it('image dialog: the media reference label reads "Reference (XREF / UID)"', () => {
        openRefDialog({ document, editor: makeEditor(), cfg: makeCfg(), kind: 'image' })
        const dialog = document.querySelector('.wt-ref-dialog')
        const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
        const lbl = dialog.querySelector('label[for="' + xref.id + '"]')
        expect(lbl.textContent).to.equal('Reference (XREF / UID) *')
    })

    it('a11y: labels associate via for/id, required fields are marked, radios are a labelled group', () => {
        openRefDialog({ document, editor: makeEditor(), cfg: makeCfg(), kind: 'link' })
        const dialog = document.querySelector('.wt-ref-dialog')

        const textInput = dialog.querySelector('input[placeholder="Link text"]')
        expect(textInput.id).to.not.equal('')
        expect(dialog.querySelector('label[for="' + textInput.id + '"]').textContent).to.equal('Link text')

        expect(dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').required).to.equal(true)

        const group = dialog.querySelector('[role="radiogroup"]')
        expect(group.getAttribute('aria-label')).to.equal('Link format')
        expect(group.querySelectorAll('input[name="refmode"]').length).to.equal(2)
    })

    describe('collapsible examples list (non-wt targets with >1 example)', () => {

        it('wp (6 examples): collapsed <details> lists all, first stays the placeholder', () => {
            const line = '[Old](#@wt=i@X@&wp=de/Webtrees)'
            const editor = {
                e: document.getElementById('ed'),
                lines: [line],
                getSelection: anchor => (anchor ? { row: 0, col: 0 } : { row: 0, col: line.length }),
                paste: sinon.stub()
            }
            openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const wpInput = dialog.querySelector('input[placeholder="de/Webtrees"]')
            expect(wpInput).to.not.equal(null)
            const details = wpInput.parentElement.querySelector('.wt-ref-examples')
            expect(details).to.not.equal(null)
            expect(details.open).to.equal(false)
            expect(details.querySelector('summary').textContent).to.equal('Examples')
            const codes = [...details.querySelectorAll('.wt-ref-example code')].map(c => c.textContent)
            expect(codes).to.deep.equal([
                'wp=de/Webtrees', 'wp=en/Webtrees', 'wp=other-subdomain/Webtrees',
                'wp=de/curid:1234', 'wp=de/Webtrees|oldid:999', 'wp=de/diff:111.222'
            ])
        })

        it('ofb (single example): explanation still shown as a collapsed <details>', () => {
            const line = '[O](#@ofb=dornbirn/BDDBBFB7531C4A2EB0F56852BDD7720F8697A5)'
            const editor = {
                e: document.getElementById('ed'),
                lines: [line],
                getSelection: anchor => (anchor ? { row: 0, col: 0 } : { row: 0, col: line.length }),
                paste: sinon.stub()
            }
            openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const ofbInput = dialog.querySelector('input[placeholder="dornbirn/BDDBBFB7531C4A2EB0F56852BDD7720F8697A5"]')
            expect(ofbInput).to.not.equal(null)
            const details = ofbInput.parentElement.querySelector('.wt-ref-examples')
            expect(details).to.not.equal(null)
            expect(details.open).to.equal(false)
            const codes = [...details.querySelectorAll('.wt-ref-example code')].map(c => c.textContent)
            expect(codes).to.deep.equal(['ofb=dornbirn/BDDBBFB7531C4A2EB0F56852BDD7720F8697A5'])
        })

        it('osm (4 examples): descriptions render as HTML (link preserved)', () => {
            const line = '[M](#@osm=17/53.619095/10.037395)'
            const editor = {
                e: document.getElementById('ed'),
                lines: [line],
                getSelection: anchor => (anchor ? { row: 0, col: 0 } : { row: 0, col: line.length }),
                paste: sinon.stub()
            }
            openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const osmInput = dialog.querySelector('input[placeholder="17/53.619095/10.037395"]')
            expect(osmInput).to.not.equal(null)
            const details = osmInput.parentElement.querySelector('.wt-ref-examples')
            expect(details).to.not.equal(null)
            const descs = details.querySelectorAll('.wt-ref-example__desc')
            expect(descs.length).to.equal(4)
            expect(descs[2].innerHTML).to.contain('<a href=') // osm-help3 carries the OSM-wiki link
        })

        it('the examples list does not change the produced markdown', () => {
            const line = '[Old](#@wt=i@X@&wp=de/Webtrees)'
            const editor = {
                e: document.getElementById('ed'),
                lines: [line],
                getSelection: anchor => (anchor ? { row: 0, col: 0 } : { row: 0, col: line.length }),
                paste: sinon.stub()
            }
            openRefDialog({ document, editor, cfg: makeCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[Old](#@wt=i@X@&wp=de/Webtrees)')
        })
    })

    describe('object picker (dialog integration)', () => {
        const tick = ms => new Promise(r => setTimeout(r, ms))
        const waitDebounce = () => tick(200) // picker debounce is 150ms

        const makePickerCfg = () => {
            const cfg = makeCfg()
            cfg.tree = 'Fam'
            cfg.record_list = 'http://x/webtrees/tree/Fam/le-record-list'
            cfg.media_list = 'http://x/webtrees/tree/Fam/le-media-list'
            cfg.uidActive = true
            return cfg
        }

        const mockFetch = (url) => {
            const u = new URL(url, 'http://x/')
            const isMedia = u.pathname.includes('le-media-list')
            const id = u.searchParams.get('id')
            const q = u.searchParams.get('q') || ''
            let items = []
            if (isMedia) {
                if (id === 'M1') items = [{ xref: 'M1', name: 'Foto', uids: ['m-uid-1'] }]
                else if (q.indexOf('fo') !== -1) items = [{ xref: 'M1', name: 'Foto', uids: ['m-uid-1'] }, { xref: 'M2', name: 'Fokus', uids: [] }]
            } else {
                if (id === 'I1') items = [{ xref: 'I1', name: 'Anna', uids: ['u-a', 'u-b'] }]
                else if (q.indexOf('an') !== -1) items = [{ xref: 'I1', name: 'Anna', uids: ['u-a', 'u-b'] }]
            }
            return { ok: true, json: () => Promise.resolve({ items }) }
        }

        it('wt picker: typing suggests, picking stores the XREF by default', async () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            dialog.querySelector('input[placeholder="Link text"]').value = 'P'
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            xref.value = 'an'
            xref.dispatchEvent(new window.Event('input'))
            await waitDebounce()
            const list = dialog.querySelector('.wt-ref-picker__list')
            expect(list.hidden).to.equal(false)
            expect(list.children[0].textContent).to.equal('Anna (I1)')
            list.children[0].dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
            expect(xref.value).to.equal('I1')
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@I1@)')
        })

        it('wt picker: XREF/UID switch stores a UID after resolve-on-open', async () => {
            window.fetch = mockFetch
            const editor = {
                e: document.getElementById('ed'),
                lines: ['[P](#@wt=@I1@)'],
                getSelection: () => ({ row: 0, col: 4 }),
                paste: sinon.stub()
            }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10) // let resolve-on-open settle
            const uidSelect = dialog.querySelector('.wt-ref-uidswitch select')
            expect([...uidSelect.options].map(o => o.value)).to.deep.equal(['u-a', 'u-b'])
            const idUid = dialog.querySelector('input[value="uid"]')
            idUid.checked = true
            idUid.dispatchEvent(new window.Event('change'))
            expect(uidSelect.hidden).to.equal(false)
            expect(uidSelect.value).to.equal('u-a')
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@u-a@)')
        })

        it('wt picker: resolve-on-open on a dangling XREF keeps the value + amber marker', async () => {
            window.fetch = mockFetch
            const editor = {
                e: document.getElementById('ed'),
                lines: ['[P](#@wt=@GONE@)'],
                getSelection: () => ({ row: 0, col: 4 }),
                paste: sinon.stub()
            }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            expect(xref.value).to.equal('GONE')
            await tick(10)
            expect(xref.classList.contains('wt-ref-unresolved')).to.equal(true)
            expect(dialog.querySelector('.wt-ref-unresolved-hint').hidden).to.equal(false)
        })

        it('media picker: typing suggests a media, picking stores its XREF (current tree)', async () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'image' })
            const dialog = document.querySelector('.wt-ref-dialog')
            dialog.querySelector('input[placeholder="Alt text"]').value = 'Foto'
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            xref.value = 'fo'
            xref.dispatchEvent(new window.Event('input'))
            await waitDebounce()
            const list = dialog.querySelector('.wt-ref-picker__list')
            expect(list.children[0].textContent).to.equal('Foto (M1)')
            list.children[0].dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
            expect(xref.value).to.equal('M1')
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('![Foto](#@id=@M1@)')
        })

        it('wt picker: cross-tree search swaps the tree segment from the Tree field', async () => {
            let lastUrl = null
            window.fetch = async (url) => { lastUrl = url; return { ok: true, json: () => Promise.resolve({ items: [] }) } }
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const tree = dialog.querySelector('input[placeholder="Tree"]')
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            tree.value = 'Other'
            xref.value = 'an'
            xref.dispatchEvent(new window.Event('input'))
            await waitDebounce()
            expect(lastUrl).to.contain('/tree/Other/le-record-list')
        })

        it('wt picker: picking a suggestion puts the display name in the status line', async () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            dialog.querySelector('input[placeholder="Link text"]').value = 'P'
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            xref.value = 'an'
            xref.dispatchEvent(new window.Event('input'))
            await waitDebounce()
            dialog.querySelector('.wt-ref-picker__list .wt-ref-picker__item').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
            const hint = dialog.querySelector('.wt-ref-unresolved-hint')
            expect(xref.value).to.equal('I1')
            expect(hint.hidden).to.equal(false)
            expect(hint.textContent).to.equal('Anna (I1)')
            expect(xref.classList.contains('wt-ref-unresolved')).to.equal(false)
        })

        it('wt picker: the XREF/UID switch + status line are grouped in the ident block under the reference input', () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            const ident = xref.closest('.wt-ref-ident')
            expect(ident).to.not.equal(null)
            expect(ident.querySelector('.wt-ref-uidswitch')).to.not.equal(null)      // XREF/UID switch inside
            expect(ident.querySelector('.wt-ref-unresolved-hint')).to.not.equal(null) // status line inside
            // the reference label now sits in a flex row (with the lookup button)
            // that is a sibling of the ident block - both share the row as parent
            const lbl = dialog.querySelector('label[for="' + xref.id + '"]')
            expect(lbl.parentElement.parentElement).to.equal(ident.parentElement)
            expect(lbl.parentElement.querySelector('.wt-ref-lookup')).to.not.equal(null)
        })

        it('wt picker: the status line sits directly below the reference input (before the switch)', () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            expect(xref.nextElementSibling).to.not.equal(null)
            expect(xref.nextElementSibling.classList.contains('wt-ref-unresolved-hint')).to.equal(true)
        })

        it('wt picker: switching back to XREF hides the UID select again', async () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            xref.value = 'an'
            xref.dispatchEvent(new window.Event('input'))
            await waitDebounce()
            dialog.querySelector('.wt-ref-picker__list .wt-ref-picker__item').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
            const uidSelect = dialog.querySelector('.wt-ref-uidswitch select')
            const idUid = dialog.querySelector('input[value="uid"]')
            const idXref = dialog.querySelector('input[value="xref"]')
            idUid.checked = true
            idUid.dispatchEvent(new window.Event('change'))
            expect(uidSelect.hidden).to.equal(false)
            idXref.checked = true
            idXref.dispatchEvent(new window.Event('change'))
            expect(uidSelect.hidden).to.equal(true)
        })

        it('wt auto-mode on open: a prefilled UID auto-selects the UID radio', async () => {
            window.fetch = (url) => {
                const u = new URL(url, 'http://x/')
                const id = u.searchParams.get('id')
                const items = id === 'UID1' ? [{ xref: 'I1', name: 'Anna', uids: ['UID1', 'UID2'] }] : []
                return { ok: true, json: () => Promise.resolve({ items }) }
            }
            const editor = { e: document.getElementById('ed'), lines: ['[P](#@wt=@UID1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10) // let resolve-on-open settle
            expect(dialog.querySelector('input[value="uid"]').checked).to.equal(true)
            expect(dialog.querySelector('input[value="xref"]').checked).to.equal(false)
            expect(dialog.querySelector('.wt-ref-uidswitch select').value).to.equal('UID1')
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@UID1@)')
        })

        it('wt auto-mode on open: a prefilled XREF keeps the XREF radio selected', async () => {
            window.fetch = mockFetch
            const editor = { e: document.getElementById('ed'), lines: ['[P](#@wt=@I1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10)
            expect(dialog.querySelector('input[value="xref"]').checked).to.equal(true)
            expect(dialog.querySelector('input[value="uid"]').checked).to.equal(false)
        })

        // field is the source of truth; the radios are fill-helpers. A UID entry
        // (uids [UID1,UID2], xref I1) auto-selects the UID radio on open.
        const uidEntryFetch = (url) => {
            const id = new URL(url, 'http://x/').searchParams.get('id')
            const items = id === 'UID1' ? [{ xref: 'I1', name: 'Anna', uids: ['UID1', 'UID2'] }] : []
            return { ok: true, json: () => Promise.resolve({ items }) }
        }

        it('wt: switching a UID entry to XREF auto-fills the field with the resolved XREF', async () => {
            window.fetch = uidEntryFetch
            const editor = { e: document.getElementById('ed'), lines: ['[P](#@wt=@UID1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10)
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            const idXref = dialog.querySelector('input[value="xref"]')
            expect(xref.value).to.equal('UID1')            // the stored UID before the flip
            idXref.checked = true
            idXref.dispatchEvent(new window.Event('change'))
            expect(xref.value).to.equal('I1')              // auto-filled with the resolved XREF
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@I1@)')
        })

        it('wt: switching back from XREF to UID fills the field with the selected UID', async () => {
            window.fetch = uidEntryFetch
            const editor = { e: document.getElementById('ed'), lines: ['[P](#@wt=@UID1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10)
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            const idXref = dialog.querySelector('input[value="xref"]')
            const idUid = dialog.querySelector('input[value="uid"]')
            idXref.checked = true; idXref.dispatchEvent(new window.Event('change'))
            idUid.checked = true;  idUid.dispatchEvent(new window.Event('change'))
            expect(xref.value).to.equal('UID1')            // the originally selected UID is restored
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@UID1@)')
        })

        it('wt: changing the UID selector mirrors the choice into the field', async () => {
            window.fetch = uidEntryFetch
            const editor = { e: document.getElementById('ed'), lines: ['[P](#@wt=@UID1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10)
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            const uidSelect = dialog.querySelector('.wt-ref-uidswitch select')
            expect(xref.value).to.equal('UID1')            // stored UID, UID mode active
            uidSelect.value = 'UID2'
            uidSelect.dispatchEvent(new window.Event('change'))
            expect(xref.value).to.equal('UID2')            // mirrored into the field
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@UID2@)')
        })

        it('wt: a lookup does not re-derive the radio (no flip), the field is the source of truth', async () => {
            window.fetch = (url) => {
                const id = new URL(url, 'http://x/').searchParams.get('id')
                // both the XREF and a UID resolve to the same object
                const items = (id === 'I1' || id === 'UID1') ? [{ xref: 'I1', name: 'Anna', uids: ['UID1', 'UID2'] }] : []
                return { ok: true, json: () => Promise.resolve({ items }) }
            }
            const editor = { e: document.getElementById('ed'), lines: ['[P](#@wt=@I1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10)
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            const idXref = dialog.querySelector('input[value="xref"]')
            const idUid = dialog.querySelector('input[value="uid"]')
            expect(idXref.checked).to.equal(true)          // opened as XREF, radio derived once
            xref.value = 'UID1'                            // type a UID, then run a lookup
            dialog.querySelector('.wt-ref-lookup').click()
            await tick(10)
            expect(idXref.checked).to.equal(true)          // still XREF - not re-derived
            expect(idUid.checked).to.equal(false)
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('[P](#@wt=@UID1@)')  // field wins (fill-helper)
        })

        it('wt lookup button: strips @-wrapping and does an exact ?id= lookup (no ?q= fallback)', async () => {
            const ids = []
            window.fetch = (url) => {
                const u = new URL(url, 'http://x/')
                const id = u.searchParams.get('id')
                if (id !== null) ids.push(id)
                const items = id === 'I1' ? [{ xref: 'I1', name: 'Anna', uids: ['u-a'] }] : []
                return { ok: true, json: () => Promise.resolve({ items }) }
            }
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = '@I1@'
            dialog.querySelector('.wt-ref-lookup').click()
            await tick(10)
            expect(ids).to.deep.equal(['I1'])
        })

        it('wt lookup button: falls back to a ?q= text search (dropdown) when not an exact id', async () => {
            const reqs = []
            window.fetch = (url) => {
                const u = new URL(url, 'http://x/')
                const id = u.searchParams.get('id')
                const q = u.searchParams.get('q') || ''
                reqs.push(id !== null ? 'id=' + id : 'q=' + q)
                const items = id !== null ? [] : (q.indexOf('an') !== -1 ? [{ xref: 'I1', name: 'Anna', uids: ['u-a'] }] : [])
                return { ok: true, json: () => Promise.resolve({ items }) }
            }
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'link' })
            const dialog = document.querySelector('.wt-ref-dialog')
            dialog.querySelector('input[placeholder="Reference (XREF / UID)"]').value = 'an'
            dialog.querySelector('.wt-ref-lookup').click()
            await tick(10)
            expect(reqs).to.deep.equal(['id=an', 'q=an'])
            const list = dialog.querySelector('.wt-ref-picker__list')
            expect(list.hidden).to.equal(false)
            expect(list.children[0].textContent).to.equal('Anna (I1)')
        })

        it('media lookup button: an exact ?id= lookup resolves a media object (@-stripped)', async () => {
            window.fetch = mockFetch
            const editor = makeEditor()
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'image' })
            const dialog = document.querySelector('.wt-ref-dialog')
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            xref.value = '@M1@'
            dialog.querySelector('.wt-ref-lookup').click()
            await tick(10)
            expect(xref.classList.contains('wt-ref-unresolved')).to.equal(false)
            expect(dialog.querySelector('.wt-ref-unresolved-hint').textContent).to.equal('Foto (M1)')
        })

        it('media: switching a UID entry to XREF auto-fills the field with the resolved XREF', async () => {
            window.fetch = (url) => {
                const id = new URL(url, 'http://x/').searchParams.get('id')
                const items = id === 'm-uid-1' ? [{ xref: 'M1', name: 'Foto', uids: ['m-uid-1'] }] : []
                return { ok: true, json: () => Promise.resolve({ items }) }
            }
            const editor = { e: document.getElementById('ed'), lines: ['![alt](#@id=@m-uid-1@)'], getSelection: () => ({ row: 0, col: 4 }), paste: sinon.stub() }
            openRefDialog({ document, editor, cfg: makePickerCfg(), kind: 'image' })
            const dialog = document.querySelector('.wt-ref-dialog')
            await tick(10)
            const xref = dialog.querySelector('input[placeholder="Reference (XREF / UID)"]')
            const idXref = dialog.querySelector('input[value="xref"]')
            expect(xref.value).to.equal('m-uid-1')         // the stored UID before the flip
            idXref.checked = true
            idXref.dispatchEvent(new window.Event('change'))
            expect(xref.value).to.equal('M1')              // auto-filled with the resolved XREF
            dialog.querySelector('.btn-primary').click()
            expect(editor.paste.firstCall.args[0]).to.equal('![alt](#@id=@M1@)')
        })
    })
})
