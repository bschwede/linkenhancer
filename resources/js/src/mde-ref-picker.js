/*
 * Copyright © 2026 The webtrees project authors
 *
 * This file is part of webtrees (https://www.webtrees.net/).
 *
 * webtrees is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * webtrees is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with webtrees. If not, see <https://www.gnu.org/licenses/>.
 */

import { normalizeId } from "./mde-ref-builders.js"

const DEFAULT_DEBOUNCE = 150

/**
 * Attach an open combobox (typeahead) to a reference text input.
 *
 * The typed value is ALWAYS the source of truth and is never cleared or
 * rejected - the dropdown only suggests. A value that cannot be resolved
 * (dangling/external/inaccessible) is kept unchanged and only flagged
 * (amber marker + hint). Resolve happens on demand via resolve(), which the
 * dialog calls after building/prefilling the field (plan 20261119_mde-objekt-
 * picker-uid-paritaet, R11).
 *
 * @param {object} p
 * @param {Document} p.document
 * @param {HTMLInputElement} p.input - the text input to enhance
 * @param {(q: string, r?: {id?: string}) => Promise<Array<{xref: string, name?: string, uids?: string[]}>>} p.fetcher
 *     Search (q) or, when {id} is set, exact resolution. Empty array = not
 *     resolvable.
 * @param {((r: {item: object, resolved: boolean, uids: string[]}) => void) | null} [p.onSelect]
 *     Called after the user picks a suggestion (input already filled).
 * @param {((r: {resolved: boolean, uids: string[], item: object|null}) => void) | null} [p.onResolveState]
 *     Called after resolve() with the resolution state.
 * @param {(id: string) => string} [p.i18n]
 * @param {number} [p.debounce]
 * @returns {{resolve: () => void, lookup: () => void, dispose: () => void}}
 */
export function attachRefPicker({ document, input, fetcher, onSelect = null, onResolveState = null, i18n = id => id, debounce = DEFAULT_DEBOUNCE }) {
    const list = document.createElement("div")
    list.className = "wt-ref-picker__list"
    list.setAttribute("role", "listbox")
    list.hidden = true

    const hint = document.createElement("div")
    hint.className = "form-text wt-ref-unresolved-hint"
    hint.hidden = true
    hint.textContent = i18n("No object was found with this identifier. The value is kept as-is.")

    const parent = input.parentElement
    if (parent) {
        if ((parent.style.position || "").trim() === "") parent.style.position = "relative"
        // the status line sits directly below the input (before the identifier
        // switch); the dropdown is an absolute overlay (positioned in position())
        // so its DOM slot is irrelevant
        input.after(hint, list)
    }

    let items = []
    let active = -1
    let timer = null
    let resolveSeq = 0
    let disposed = false

    function position() {
        if (!parent) return
        list.style.top = (input.offsetTop + input.offsetHeight) + "px"
        list.style.left = input.offsetLeft + "px"
    }

    function highlight() {
        const els = list.children
        for (let i = 0; i < els.length; i++) {
            els[i].classList.toggle("wt-ref-picker__item--active", i === active)
        }
    }

    function render() {
        list.replaceChildren()
        if (!items.length) {
            list.hidden = true
            return
        }
        items.forEach((it, i) => {
            const el = document.createElement("div")
            el.className = "wt-ref-picker__item"
            el.setAttribute("role", "option")
            el.dataset.xref = it.xref
            el.textContent = displayLabel(it)
            el.addEventListener("mousedown", ev => { ev.preventDefault(); choose(i) })
            list.appendChild(el)
        })
        position()
        list.hidden = false
    }

    function show(arr) {
        items = arr || []
        active = items.length ? 0 : -1
        highlight()
        render()
    }

    function close() {
        items = []
        active = -1
        list.hidden = true
        list.replaceChildren()
    }

    function choose(i) {
        const it = items[i]
        if (!it) return
        input.value = it.xref
        const uids = it.uids || []
        close()
        setStatus("resolved", displayLabel(it))
        if (onSelect) onSelect({ item: it, resolved: true, uids })
        if (onResolveState) onResolveState({ resolved: true, uids, item: it })
    }

    async function search() {
        const q = normalizeId(input.value)
        if (!q) { close(); setStatus("idle"); return }
        // the value is being (re)typed - any previous resolution is now stale
        setStatus("idle")
        let res = []
        try { res = (await fetcher(q)) || [] } catch (e) { res = [] }
        if (disposed) return
        show(res)
    }

    function scheduleSearch() {
        if (timer) clearTimeout(timer)
        timer = setTimeout(search, debounce)
    }

    // the display label of a resolved item - identical to the dropdown items
    function displayLabel(it) {
        return it.name && it.name !== it.xref ? `${it.name} (${it.xref})` : it.xref
    }

    // status line under the reference input: idle (hidden) | resolved (shows
    // the display name) | unresolved (amber "not found", value kept as-is)
    function setStatus(kind, text) {
        const unres = kind === "unresolved"
        input.classList.toggle("wt-ref-unresolved", unres)
        hint.classList.toggle("wt-ref-unresolved-hint--unresolved", unres)
        if (unres) hint.textContent = i18n("No object was found with this identifier. The value is kept as-is.")
        else if (kind === "resolved") hint.textContent = text
        hint.hidden = kind === "idle"
    }

    // exact ?id= resolution: applies the status + onResolveState side effects and
    // returns whether the value resolved, so lookup() can fall back to a text
    // search. Any @-wrapping in the value is stripped by normalizeId.
    async function doResolve() {
        const id = normalizeId(input.value)
        if (!id) { setStatus("idle"); return false }
        const seq = ++resolveSeq
        let res = []
        try { res = (await fetcher("", { id })) || [] } catch (e) { res = [] }
        if (disposed || seq !== resolveSeq) return false
        const ok = res.length > 0
        const uids = ok ? (res[0].uids || []) : []
        if (onResolveState) onResolveState({ resolved: ok, uids, item: ok ? res[0] : null })
        setStatus(ok ? "resolved" : "unresolved", ok ? displayLabel(res[0]) : "")
        return ok
    }

    async function resolve() {
        return doResolve()
    }

    // explicit user request (the "look up" button): try an exact ?id= resolution
    // first, then fall back to a ?q= text search (the dropdown) when the value
    // is not an exact identifier. Both paths strip any @-wrapping (normalizeId).
    async function lookup() {
        if (!(await doResolve())) await search()
    }

    function onKeyDown(ev) {
        if (list.hidden) return
        if (ev.key === "ArrowDown") { ev.preventDefault(); active = Math.min(active + 1, items.length - 1); highlight() }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); active = Math.max(active - 1, 0); highlight() }
        else if (ev.key === "Enter" && active >= 0) { ev.preventDefault(); choose(active) }
        else if (ev.key === "Escape") { ev.preventDefault(); close() }
    }

    function onBlur() { setTimeout(() => { if (!disposed) close() }, 0) }

    input.addEventListener("input", scheduleSearch)
    input.addEventListener("keydown", onKeyDown)
    input.addEventListener("blur", onBlur)

    return {
        resolve,
        lookup,
        dispose() {
            disposed = true
            if (timer) clearTimeout(timer)
            input.removeEventListener("input", scheduleSearch)
            input.removeEventListener("keydown", onKeyDown)
            input.removeEventListener("blur", onBlur)
            list.remove()
            hint.remove()
        }
    }
}
