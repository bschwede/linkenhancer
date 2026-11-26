import { expect } from 'chai'
import { JSDOM } from 'jsdom'
import { attachRefPicker } from '../src/mde-ref-picker.js'

const tick = ms => new Promise(r => setTimeout(r, ms))

describe('attachRefPicker', () => {

    let dom
    let document
    let window
    let input

    const mockFetcher = (q, { id } = {}) => Promise.resolve(
        id !== undefined
            ? (id === 'I1' ? [{ xref: 'I1', name: 'Anna', uids: ['u-a', 'u-b'] }] : [])
            : (q === 'an' ? [{ xref: 'I1', name: 'Anna', uids: ['u-a'] }, { xref: 'I2', name: 'Anni', uids: [] }] : [])
    )

    beforeEach(() => {
        dom = new JSDOM(`<body><div id="row"><input id="ref" type="text"></div></body>`)
        window = dom.window
        document = window.document
        input = document.getElementById('ref')
    })

    it('shows suggestions after a (debounced) search', async () => {
        attachRefPicker({ document, input, fetcher: mockFetcher, debounce: 0 })
        input.value = 'an'
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        const list = document.querySelector('.wt-ref-picker__list')
        expect(list.hidden).to.equal(false)
        expect(list.children.length).to.equal(2)
        expect(list.children[0].textContent).to.equal('Anna (I1)')
        expect(list.children[1].textContent).to.equal('Anni (I2)')
    })

    it('closes the list for an empty value', async () => {
        attachRefPicker({ document, input, fetcher: mockFetcher, debounce: 0 })
        input.value = 'an'
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        input.value = ''
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        expect(document.querySelector('.wt-ref-picker__list').hidden).to.equal(true)
    })

    it('selecting a suggestion fills the input and reports the uids', async () => {
        let selected = null
        attachRefPicker({ document, input, fetcher: mockFetcher, debounce: 0, onSelect: r => { selected = r } })
        input.value = 'an'
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        const first = document.querySelector('.wt-ref-picker__list').children[0]
        first.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
        expect(input.value).to.equal('I1')
        expect(selected.resolved).to.equal(true)
        expect(selected.uids).to.deep.equal(['u-a'])
        expect(selected.item.xref).to.equal('I1')
        expect(document.querySelector('.wt-ref-picker__list').hidden).to.equal(true)
    })

    it('resolve() on a resolvable id reports resolved + uids, no amber marker', async () => {
        let state = null
        const picker = attachRefPicker({ document, input, fetcher: mockFetcher, onResolveState: r => { state = r } })
        input.value = 'I1'
        await picker.resolve()
        expect(state.resolved).to.equal(true)
        expect(state.uids).to.deep.equal(['u-a', 'u-b'])
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(false)
    })

    it('resolve() on an unknown id keeps the value and marks it unresolved', async () => {
        let state = null
        const picker = attachRefPicker({ document, input, fetcher: mockFetcher, onResolveState: r => { state = r } })
        input.value = 'NOPE'
        await picker.resolve()
        expect(input.value).to.equal('NOPE')
        expect(state.resolved).to.equal(false)
        expect(state.uids).to.deep.equal([])
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(true)
        const hint = document.querySelector('.wt-ref-unresolved-hint')
        expect(hint.hidden).to.equal(false)
        expect(hint.classList.contains('wt-ref-unresolved-hint--unresolved')).to.equal(true)
    })

    it('resolve() on a resolvable id shows the display name in the status line (not the not-found hint)', async () => {
        const picker = attachRefPicker({ document, input, fetcher: mockFetcher })
        input.value = 'I1'
        await picker.resolve()
        const hint = document.querySelector('.wt-ref-unresolved-hint')
        expect(hint.hidden).to.equal(false)
        expect(hint.textContent).to.equal('Anna (I1)')
        expect(hint.classList.contains('wt-ref-unresolved-hint--unresolved')).to.equal(false)
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(false)
    })

    it('picking a suggestion shows its display name in the status line', async () => {
        attachRefPicker({ document, input, fetcher: mockFetcher, debounce: 0 })
        input.value = 'an'
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        document.querySelector('.wt-ref-picker__list').children[0].dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }))
        const hint = document.querySelector('.wt-ref-unresolved-hint')
        expect(input.value).to.equal('I1')
        expect(hint.hidden).to.equal(false)
        expect(hint.textContent).to.equal('Anna (I1)')
        expect(hint.classList.contains('wt-ref-unresolved-hint--unresolved')).to.equal(false)
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(false)
    })

    it('typing clears a stale unresolved status back to idle (hidden)', async () => {
        const picker = attachRefPicker({ document, input, fetcher: mockFetcher, debounce: 0 })
        input.value = 'NOPE'
        await picker.resolve()
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(true)
        expect(document.querySelector('.wt-ref-unresolved-hint').hidden).to.equal(false)
        // the user re-types - the stale "not found" must clear
        input.value = 'an'
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(false)
        expect(document.querySelector('.wt-ref-unresolved-hint').hidden).to.equal(true)
    })

    it('resolve() on an empty value does not call the fetcher', async () => {
        let calls = 0
        const picker = attachRefPicker({ document, input, fetcher: () => { calls++; return Promise.resolve([]) } })
        input.value = ''
        await picker.resolve()
        expect(calls).to.equal(0)
        expect(input.classList.contains('wt-ref-unresolved')).to.equal(false)
    })

    it('search() strips @-wrapping before the ?q= text search', async () => {
        const qs = []
        attachRefPicker({ document, input, fetcher: q => { qs.push(q); return Promise.resolve([]) }, debounce: 0 })
        input.value = '@an@'
        input.dispatchEvent(new window.Event('input'))
        await tick(5)
        expect(qs).to.deep.equal(['an'])
    })

    it('lookup() does an exact ?id= resolve when the value is an exact identifier (no ?q= fallback)', async () => {
        const calls = []
        const fetcher = (q, { id } = {}) => {
            calls.push(id !== undefined ? { id } : { q })
            return Promise.resolve(id === 'I1' ? [{ xref: 'I1', name: 'Anna', uids: ['u-a'] }] : [])
        }
        let state = null
        const picker = attachRefPicker({ document, input, fetcher, onResolveState: r => { state = r } })
        input.value = '@I1@'
        await picker.lookup()
        expect(state.resolved).to.equal(true)
        expect(state.uids).to.deep.equal(['u-a'])
        expect(calls).to.deep.equal([{ id: 'I1' }])
    })

    it('lookup() falls back to a ?q= text search (dropdown) when the value is not an exact identifier', async () => {
        const calls = []
        const fetcher = (q, { id } = {}) => {
            calls.push(id !== undefined ? { id } : { q })
            return Promise.resolve(id !== undefined ? [] : (q === 'an' ? [{ xref: 'I1', name: 'Anna', uids: ['u-a'] }] : []))
        }
        const picker = attachRefPicker({ document, input, fetcher, debounce: 0 })
        input.value = 'an'
        await picker.lookup()
        expect(calls).to.deep.equal([{ id: 'an' }, { q: 'an' }])
        const list = document.querySelector('.wt-ref-picker__list')
        expect(list.hidden).to.equal(false)
        expect(list.children[0].textContent).to.equal('Anna (I1)')
    })

    it('dispose() removes the dropdown and hint', () => {
        const picker = attachRefPicker({ document, input, fetcher: mockFetcher, debounce: 0 })
        expect(document.querySelector('.wt-ref-picker__list')).to.not.equal(null)
        picker.dispose()
        expect(document.querySelector('.wt-ref-picker__list')).to.equal(null)
        expect(document.querySelector('.wt-ref-unresolved-hint')).to.equal(null)
    })
})
