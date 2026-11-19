import { expect } from 'chai'
import sinon from 'sinon'
import { JSDOM } from 'jsdom'

import { attachHeadingHotkeys } from '../src/mde-keybindings.js'

describe('attachHeadingHotkeys', () => {

    let dom
    let document
    let window

    beforeEach(() => {
        dom = new JSDOM(`
            <body>
                <div id="ed" contenteditable="true"></div>
            </body>
        `, { pretendToBeVisual: true })
        window = dom.window
        document = window.document
    })

    const makeEditor = (stateValue) => {
        const editor = {
            e: document.getElementById('ed'),
            getCommandState: sinon.stub(),
            setCommandState: sinon.stub()
        }
        editor.getCommandState.returns({ h2: stateValue, h3: stateValue, h4: stateValue, h5: stateValue, h6: stateValue })
        return editor
    }

    const press = (editor, init) => {
        const ev = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
        editor.e.dispatchEvent(ev)
        return ev
    }

    it('binds Ctrl-Shift-2 to setCommandState("h2", true) when not active', () => {
        const editor = makeEditor(false)
        attachHeadingHotkeys(editor)
        const ev = press(editor, { code: 'Digit2', key: '2', ctrlKey: true, shiftKey: true })
        expect(editor.setCommandState.calledOnceWith('h2', true)).to.equal(true)
        expect(ev.defaultPrevented).to.equal(true)
    })

    it('toggles off (false) when the level is already active', () => {
        const editor = makeEditor(true)
        attachHeadingHotkeys(editor)
        press(editor, { code: 'Digit2', key: '2', ctrlKey: true, shiftKey: true })
        expect(editor.setCommandState.calledOnceWith('h2', false)).to.equal(true)
    })

    it('binds Ctrl-Shift-3..6 to h3..h6', () => {
        for (const n of ['3', '4', '5', '6']) {
            const editor = makeEditor(false)
            attachHeadingHotkeys(editor)
            press(editor, { code: `Digit${n}`, key: n, ctrlKey: true, shiftKey: true })
            expect(editor.setCommandState.calledOnceWith(`h${n}`, true)).to.equal(true)
        }
    })

    it('does nothing without the required modifiers', () => {
        for (const init of [
            { code: 'Digit2', key: '2' },
            { code: 'Digit2', key: '2', ctrlKey: true },
            { code: 'Digit2', key: '2', shiftKey: true },
            { code: 'Digit2', key: '2', ctrlKey: true, shiftKey: true, altKey: true }
        ]) {
            const editor = makeEditor(false)
            attachHeadingHotkeys(editor)
            press(editor, init)
            expect(editor.setCommandState.called).to.equal(false)
        }
    })

    it('ignores Digit1 and letter keys', () => {
        const editor = makeEditor(false)
        attachHeadingHotkeys(editor)
        press(editor, { code: 'Digit1', key: '1', ctrlKey: true, shiftKey: true })
        press(editor, { code: 'KeyA', key: 'A', ctrlKey: true, shiftKey: true })
        expect(editor.setCommandState.called).to.equal(false)
    })

    it('does not fire for keys pressed outside the editor element', () => {
        const editor = makeEditor(false)
        attachHeadingHotkeys(editor)
        document.body.dispatchEvent(
            new window.KeyboardEvent('keydown', { code: 'Digit2', key: '2', ctrlKey: true, shiftKey: true, bubbles: true })
        )
        expect(editor.setCommandState.called).to.equal(false)
    })

    it('detachHeadingHotkeys() removes the listener', () => {
        const editor = makeEditor(false)
        attachHeadingHotkeys(editor)
        editor.detachHeadingHotkeys()
        press(editor, { code: 'Digit2', key: '2', ctrlKey: true, shiftKey: true })
        expect(editor.setCommandState.called).to.equal(false)
    })
})
