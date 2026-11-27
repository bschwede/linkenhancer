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

import { buildLinkMenu } from "./le-link-menu.js"
import { getLETargetCfg } from "./le-config.js"
import { getLErecTypes } from "./le-xref-parser.js"
import {
    buildWtValue, buildEnhancedHref, buildPlainHref, splitLinkDest,
    parseLinkSelection, parseEnhancedHref, parseWtValue,
    buildImageHref, parseImageSelection, parseImageHref, normalizeId
} from "./mde-ref-builders.js"
import { attachRefPicker } from "./mde-ref-picker.js"

function makeEl(document, tag, attrs = {}, ...children) {
    const node = document.createElement(tag)
    for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue
        if (k === "class") node.className = v
        else if (k === "text") node.textContent = v
        else if (k.startsWith("on")) node.addEventListener(k.slice(2).toLowerCase(), v)
        else node.setAttribute(k, v === true ? "" : v)
    }
    for (const c of children.flat()) {
        if (c == null) continue
        node.append(c.nodeType ? c : document.createTextNode(c))
    }
    return node
}

// unique ids for label<->control association (for/id); monotonic so repeated
// dialog opens never collide
let refIdSeq = 0
const nextRefId = () => `wt-ref-${++refIdSeq}`

function label(document, i18n, key, req = false, forEl = null) {
    const attrs = { class: "form-label", text: i18n(key) + (req ? " *" : "") }
    if (forEl) {
        if (!forEl.id) forEl.id = nextRefId()
        attrs.for = forEl.id
    }
    return makeEl(document, "label", attrs)
}

// swap the tree segment of a route-built endpoint URL to (possibly) another tree.
// urlmode-aware: pretty URLs carry the tree as a path segment (/tree/<name>), while
// default (non-rewritten) URLs carry the route in the "route" query param with slashes
// encoded as %2F (cf. RouteFactory::route() and le-link-processor.js's separator map).
export function swapTree(url, from, to, urlmode = "pretty") {
    if (!url || !to || to === from) return url
    const sep = urlmode === "pretty" ? "/" : "%2F"
    return url.replace(`/tree/${from}`.replaceAll("/", sep), `/tree/${to}`.replaceAll("/", sep))
}

// fetch a picker data endpoint (?type=&q= for search, ?id= for exact resolve);
// returns [{xref, name, uids}] (empty = not resolvable / no fetch available)
async function fetchRefList(document, baseUrl, homeTree, targetTree, urlmode, params) {
    if (!baseUrl) return []
    const fetchFn = (document.defaultView && document.defaultView.fetch)
        || (typeof fetch !== "undefined" ? fetch : null)
    if (!fetchFn) return []
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(params || {})) {
        if (v !== undefined && v !== null && v !== "") qs.set(k, v)
    }
    const base = swapTree(baseUrl, homeTree, targetTree, urlmode)
    const url = base + (base.includes("?") ? "&" : "?") + qs.toString()
    try {
        const res = await fetchFn(url, { headers: { Accept: "application/json" } })
        if (!res.ok) return []
        const data = await res.json()
        return Array.isArray(data.items) ? data.items : []
    } catch (e) {
        return []
    }
}

// "Identifier: XREF / UID" switch + uid selector. The reference field is the single
// source of truth (chosen() reads it); the radios are fill-helpers that pre-fill the
// field with the object's XREF (XREF mode) or a chosen UID (UID mode) when toggled.
// reflect(r) mirrors a picker resolution into the switch and - the first time, only if
// the user has not chosen yet - derives the radio from the stored value. The UID radio
// is disabled when the UID feature is off.
function makeIdSwitch(document, i18n, name, uidActive = true, fieldEl = null) {
    const idXref = makeEl(document, "input", { type: "radio", name, value: "xref", checked: true })
    const idUid = makeEl(document, "input", { type: "radio", name, value: "uid", disabled: !uidActive })
    const uidSelect = makeEl(document, "select", { class: "form-select form-select-sm uid-select", hidden: true })
    const sync = () => { uidSelect.hidden = !(idUid.checked && uidSelect.options.length) }
    let lastXref = ""
    let userTouched = false
    let reflected = false
    // user-driven radio change (a programmatic .checked in selectUid/selectXref does not
    // fire "change"): fill the field with the chosen identifier
    const onRadioChange = () => {
        userTouched = true
        sync()
        if (!fieldEl) return
        if (idXref.checked && lastXref) fieldEl.value = lastXref
        else if (idUid.checked && uidSelect.value) fieldEl.value = uidSelect.value
    }
    idXref.addEventListener("change", onRadioChange)
    idUid.addEventListener("change", onRadioChange)
    // user picks another UID from the selector -> mirror it into the field
    uidSelect.addEventListener("change", () => { if (fieldEl && idUid.checked) fieldEl.value = uidSelect.value })
    const setUids = (list) => {
        const prev = uidSelect.value
        const arr = Array.isArray(list) ? list.filter(Boolean) : []
        // spread: replaceChildren() takes a list of nodes, not a single array
        uidSelect.replaceChildren(...arr.map(u => makeEl(document, "option", { value: u, text: u })))
        if (prev && [...uidSelect.options].some(o => o.value === prev)) uidSelect.value = prev
        sync()
    }
    // programmatic selection (auto-mode). A programmatic .checked does not fire
    // "change", so sync() is called explicitly to show/hide the UID selector.
    const selectXref = () => {
        idXref.checked = true
        idUid.checked = false
        sync()
    }
    const selectUid = (value) => {
        if (idUid.disabled) { selectXref(); return }
        idUid.checked = true
        idXref.checked = false
        if (value && [...uidSelect.options].some(o => o.value === value)) uidSelect.value = value
        sync()
    }
    // mirror a picker resolution: keep the uid selector + last resolved XREF fresh, and
    // (the first time, only if the user has not chosen yet) derive the radio from the
    // stored value - afterwards the user's radio choice is respected
    const reflect = (r) => {
        setUids(r.uids)
        if (r.item && r.item.xref) lastXref = normalizeId(r.item.xref) || lastXref
        if (!reflected && !userTouched) {
            reflected = true
            const v = fieldEl ? normalizeId(fieldEl.value) : ""
            if (r.resolved && v && (r.uids || []).includes(v)) selectUid(v)
            else selectXref()
        }
    }
    const wrap = makeEl(document, "div", { class: "wt-ref-uidswitch" },
        makeEl(document, "div", { role: "radiogroup", "aria-label": i18n("Identifier"), class: (uidActive ?  'd-block' : 'd-none') },
            makeEl(document, "label", { class: "form-check" }, idXref, makeEl(document, "span", { text: "XREF" })),
            makeEl(document, "label", { class: "form-check" }, idUid, makeEl(document, "span", { text: "UID" }))),
        uidSelect)
    return { wrap, reflect, chosen: (fallback) => normalizeId(fieldEl ? fieldEl.value : "") || fallback }
}

/**
 * Find a Markdown reference ("[text](href)" / "![alt](url \"title\")") on a line
 * that spans the given column (the caret sits inside it). Returns
 * {full, start, end} or null - used to pre-fill + replace an existing reference
 * when the caret is placed inside it (not only when it is fully selected).
 */
function findRefAt(line, col) {
    const re = /!?\[[^\]]*\]\([^)]*\)/g
    let m
    while ((m = re.exec(line)) !== null) {
        const start = m.index
        const end = m.index + m[0].length
        if (col >= start && col <= end) return { full: m[0], start, end }
    }
    return null
}

/**
 * Build the "link" form into container; return a read() function that yields
 * the Markdown to paste (or null if the form is empty/invalid).
 */
function buildLinkForm(document, i18n, container, cfg, existing) {
    const menu = buildLinkMenu(getLETargetCfg(cfg, getLErecTypes), getLErecTypes())
    // shared "Reference" label, target-specific term substituted
    const refLabel = i18n("Reference (%s)").replace("%s", (!!cfg.uidActive ? "XREF / UID" : "XREF"))

    // tree-input datalist: suggests the site's trees but stays unbound - any value
    // is allowed (a cross-reference may point at a tree on another instance). One
    // shared <datalist> per dialog; every wt tree input references it by id.
    const treeList = Array.isArray(cfg.trees) ? cfg.trees : []
    const treeNames = new Set(treeList.map(t => (t && t.name) ? String(t.name).toLowerCase() : "").filter(Boolean))
    const treeDatalist = treeNames.size
        ? makeEl(document, "datalist", { id: "wt-tree-list" },
            treeList.filter(t => t && t.name).map(t => makeEl(document, "option", { value: t.name })))
        : null
    if (treeDatalist) container.append(treeDatalist)
    // flag a non-empty tree value that is not one of the known trees (amber)
    const markTree = input => {
        const v = (input.value || "").trim()
        input.classList.toggle("wt-tree-unresolved", v !== "" && !treeNames.has(v.toLowerCase()))
    }

    const textInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: i18n("Link text") })
    const modeEnh = makeEl(document, "input", { type: "radio", name: "refmode", value: "enh", checked: true })
    const modePlain = makeEl(document, "input", { type: "radio", name: "refmode", value: "plain" })
    const urlInput = makeEl(document, "input", { type: "text", class: "form-control", required: true, placeholder: "https://…" })
    const plainTitleInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: i18n("Title") })
    const rowsBox = makeEl(document, "div", { class: "wt-ref-rows" })
    const overflowInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: "key=value&key=value" })

    const rows = []
    const addRow = (key, preset = {}) => {
        const rowCfg = menu.find(m => m.key === key) || menu[0]
        const rowEl = makeEl(document, "div", { class: "wt-ref-row" })
        const row = { key: rowCfg.key, toPair: null }
        const head = makeEl(document, "div", { class: "wt-ref-row__head" }, makeEl(document, "strong", { text: rowCfg.name + (rowCfg.isWt ? "" : " *") }))
        const removeBtn = makeEl(document, "button", { type: "button", class: "btn btn-sm btn-outline-danger", text: "×" })
        head.append(removeBtn)
        rowEl.append(head)

        if (rowCfg.isWt) {
            const recTypes = rowCfg.recTypes || {}
            const typeSel = makeEl(document, "select", { class: "form-select  w-50" },
                makeEl(document, "option", { value: "", text: i18n("Auto") }),
                Object.entries(recTypes).map(([k, lbl]) => makeEl(document, "option", { value: k, text: lbl })))
            const xrefInput = makeEl(document, "input", { type: "text", class: "form-control w-75", required: true, placeholder: refLabel })
            const treeInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: i18n("Tree"), list: treeDatalist ? "wt-tree-list" : null })
            const diaChk = makeEl(document, "input", { type: "checkbox", class: "form-check-input" })
            const idSwitch = makeIdSwitch(document, i18n, "idsw-" + nextRefId(), !!cfg.uidActive, xrefInput)
            // group the reference input with its XREF/UID switch + picker status
            // line in one block directly under the label (the picker appends its
            // dropdown + status to the input's parent = this wrapper)
            const identWrap = makeEl(document, "div", { class: "wt-ref-ident" }, xrefInput)
            identWrap.append(idSwitch.wrap)
            // explicit "look up identifier" button: forces an exact ?id= lookup,
            // falling back to a ?q= text search (dropdown). Placed in the label
            // row so it stays clear of the picker's absolutely-positioned overlay.
            const lookupBtn = makeEl(document, "button", {
                type: "button", class: "btn btn-sm btn-outline-secondary wt-ref-lookup",
                "aria-label": i18n("Look up identifier"), title: i18n("Look up identifier")
            }, makeEl(document, "i", { class: "fa-solid fa-magnifying-glass", "aria-hidden": "true" }))
            const refLabelRow = makeEl(document, "div", { class: "d-flex justify-content-between align-items-center" },
                label(document, i18n, refLabel, true, xrefInput), lookupBtn)
            // most-edited values first (XREF, tree); the rarely-changed record
            // type (default "auto") and the optional diagram link go last
            rowEl.append(
                refLabelRow, identWrap,
                label(document, i18n, "Tree", false, treeInput), treeInput,
                label(document, i18n, "Record type", false, typeSel), typeSel,
                makeEl(document, "label", { class: "form-check" }, diaChk, makeEl(document, "span", { text: i18n("Interactive tree") }))
            )
            // object picker: attached only AFTER the input is in the DOM (it
            // appends its dropdown + status to the input's parent = identWrap);
            // searches the tree from the "Tree" field (cross-tree, fallback =
            // current tree); the typed value stays the source of truth
            // mirror the picker resolution into the id switch (uid selector + last
            // resolved XREF); the radio is derived once from the stored value, then
            // the user's choice is respected (a lookup no longer re-flips it)
            const applyPickerState = (r) => idSwitch.reflect(r)
            row.picker = attachRefPicker({
                document, input: xrefInput, i18n,
                fetcher: (q, { id } = {}) => fetchRefList(document, cfg.record_list, cfg.tree, treeInput.value.trim(), cfg.urlmode, {
                    ...(typeSel.value ? { type: typeSel.value } : {}),
                    ...(id !== undefined ? { id } : { q })
                }),
                onSelect: applyPickerState,
                onResolveState: applyPickerState
            })
            lookupBtn.addEventListener("click", () => { if (row.picker) row.picker.lookup() })
            // the diagram link is only rendered for individuals (le-link-processor.js:127):
            // checking it forces type "i"; switching away from "i" unchecks it again
            diaChk.addEventListener("change", () => { if (diaChk.checked) typeSel.value = "i" })
            typeSel.addEventListener("change", () => { if (typeSel.value !== "i" && diaChk.checked) diaChk.checked = false })
            xrefInput.addEventListener("blur", () => { xrefInput.value = normalizeId(xrefInput.value) })
            // keep the amber "unknown tree" flag in sync as the value changes
            treeInput.addEventListener("input", () => markTree(treeInput))
            treeInput.addEventListener("change", () => markTree(treeInput))
            row.toPair = () => {
                const x = normalizeId(xrefInput.value)
                if (!x) return null
                const dia = diaChk.checked
                const chosen = idSwitch.chosen(x)
                return { key: "wt", value: buildWtValue({ letter: dia ? "i" : typeSel.value, xref: chosen, newtree: treeInput.value, dia }) }
            }
            if (preset.letter) typeSel.value = preset.letter
            if (preset.xref) xrefInput.value = preset.xref
            if (preset.newtree) { treeInput.value = preset.newtree; markTree(treeInput) }
            if (preset.dia) {
                diaChk.checked = true
                typeSel.value = "i"
            }
        } else {
            const valueInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: rowCfg.example })
            rowEl.append(valueInput)
            // show the parameter example(s) + explanation as a collapsed
            // <details> whenever at least one exists - the explanation stays
            // useful after the placeholder disappears once the user starts typing
            if (rowCfg.help && rowCfg.help.length > 0) {
                const lines = rowCfg.help.map(h => {
                    const desc = makeEl(document, "span", { class: "wt-ref-example__desc" })
                    desc.innerHTML = h.n // trusted module i18n; may carry HTML (e.g. osm-help3 link)
                    return makeEl(document, "div", { class: "wt-ref-example" },
                        makeEl(document, "code", { text: `${rowCfg.key}=${h.e}` }), desc)
                })
                rowEl.append(makeEl(document, "details", { class: "wt-ref-examples" },
                    makeEl(document, "summary", { text: i18n("Examples") }), ...lines))
            }
            row.toPair = () => {
                const v = valueInput.value.trim()
                return v ? { key: rowCfg.key, value: v } : null
            }
            if (preset.value != null) valueInput.value = preset.value
        }

        removeBtn.addEventListener("click", () => {
            if (row.picker) row.picker.dispose()
            rows.splice(rows.indexOf(row), 1)
            rowEl.remove()
        })
        rowsBox.append(rowEl)
        rows.push(row)
        return row
    }

    const addSelect = makeEl(document, "select", { class: "form-select" },
        menu.map(m => makeEl(document, "option", { value: m.key, text: m.name, selected: m.isWt })))
    const addBtn = makeEl(document, "button", { type: "button", class: "btn btn-sm btn-outline-secondary", text: i18n("Add target") })
    addBtn.addEventListener("click", () => addRow(addSelect.value))

    const enhBox = makeEl(document, "div", { class: "wt-ref-enhanced" },
        rowsBox,
        makeEl(document, "div", { id: 'wt-ref-target-select', class: "d-flex gap-2" }, addSelect, addBtn),
        label(document, i18n, "Additional key=value pairs (raw)", false, overflowInput),
        overflowInput
    )
    const plainBox = makeEl(document, "div", { class: "wt-ref-plain", hidden: true },
        label(document, i18n, "Plain URL", true, urlInput),
        urlInput,
        label(document, i18n, "Title", false, plainTitleInput),
        plainTitleInput
    )
    const sync = () => {
        const isPlain = modePlain.checked
        plainBox.hidden = !isPlain
        enhBox.hidden = isPlain
    }
    modeEnh.addEventListener("change", sync)
    modePlain.addEventListener("change", sync)

    container.append(
        label(document, i18n, "Link text", false, textInput), textInput,
        makeEl(document, "div", { role: "radiogroup", "aria-label": i18n("Link format") },
            makeEl(document, "label", { class: "form-check" }, modeEnh, makeEl(document, "span", { text: i18n("Enhanced (webtrees)") })),
            makeEl(document, "label", { class: "form-check" }, modePlain, makeEl(document, "span", { text: i18n("Plain URL") }))
        ),
        enhBox,
        plainBox,
        makeEl(document, "div", { class: "form-text", text: i18n("Fields marked with * are required") })
    )

    addRow("wt")

    if (existing) {
        textInput.value = existing.text
        const pairs = parseEnhancedHref(existing.href)
        if (pairs) {
            rows.forEach(r => { if (r.picker) r.picker.dispose() })
            rows.length = 0
            rowsBox.replaceChildren()
            for (const p of pairs) {
                if (p.key === "wt") {
                    const w = parseWtValue(p.value) || {}
                    addRow("wt", { letter: w.type, xref: w.xref, newtree: w.newtree, dia: w.dia })
                } else {
                    addRow(p.key, { value: p.value })
                }
            }
        } else {
            modePlain.checked = true
            modeEnh.checked = false
            sync()
            const { url, title } = splitLinkDest(existing.href)
            urlInput.value = url
            plainTitleInput.value = title
        }
    }

    // resolve-on-open: check any prefilled object value (async, non-blocking);
    // an unresolvable value is kept as-is and only flagged (amber marker)
    for (const r of rows) { if (r.picker) r.picker.resolve() }

    return () => {
        if (modePlain.checked) {
            const url = urlInput.value.trim()
            const title = plainTitleInput.value.trim()
            return url ? `[${textInput.value}](${buildPlainHref(url, title)})` : null
        }
        const pairs = rows.map(r => r.toPair()).filter(Boolean)
        if (!pairs.length) return null
        let href = buildEnhancedHref(pairs)
        const ov = overflowInput.value.trim()
        if (ov) href += `&${ov}`
        return `[${textInput.value}](${href})`
    }
}

/**
 * Build the "image" form into container; return a read() function that yields
 * the Markdown to paste (or null if empty/invalid).
 */
function buildImageForm(document, i18n, container, cfg, existing) {
    // shared "Reference" label, target-specific term substituted (2b)
    const refLabel = i18n("Reference (%s)").replace("%s", (!!cfg.uidActive ? "XREF / UID" : "XREF") )
    const altInput = makeEl(document, "input", { type: "text", class: "form-control", required: true, placeholder: i18n("Alt text") })
    const kindMedia = makeEl(document, "input", { type: "radio", name: "imgkind", value: "media", checked: true })
    const kindPublic = makeEl(document, "input", { type: "radio", name: "imgkind", value: "public" })
    const kindStd = makeEl(document, "input", { type: "radio", name: "imgkind", value: "std" })
    const xrefInput = makeEl(document, "input", { type: "text", class: "form-control", required: true, placeholder: refLabel })
    const imgInput = makeEl(document, "input", { type: "number", class: "form-control w-50", min: 1, step: 1, placeholder: i18n("Image #") })
    const relpathInput = makeEl(document, "input", { type: "text", class: "form-control", required: true, placeholder: i18n("Relative path") })
    const stdInput = makeEl(document, "input", { type: "text", class: "form-control", required: true, placeholder: "https://…" })
    const wInput = makeEl(document, "input", { type: "text", class: "form-control w-50", placeholder: i18n("Width") })
    const hInput = makeEl(document, "input", { type: "text", class: "form-control w-50", placeholder: i18n("Height") })
    const cnameInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: i18n("CSS classes (space-separated)") })
    const titleInput = makeEl(document, "input", { type: "text", class: "form-control", placeholder: i18n("Title") })

    // object picker: media objects in the CURRENT tree only (the image "id"
    // has no tree parameter); the typed value stays the source of truth
    const idSwitch = makeIdSwitch(document, i18n, "idsw-" + nextRefId(), !!cfg.uidActive, xrefInput)
    // group the media reference input with its XREF/UID switch + picker status
    // line in one block directly under the label (the picker appends its
    // dropdown + status to the input's parent = this wrapper)
    const identWrap = makeEl(document, "div", { class: "wt-ref-ident" }, xrefInput)
    identWrap.append(idSwitch.wrap)
    // explicit "look up identifier" button: exact ?id= lookup, ?q= text-search
    // fallback. Placed in the label row, clear of the picker overlay.
    const lookupBtn = makeEl(document, "button", {
        type: "button", class: "btn btn-sm btn-outline-secondary wt-ref-lookup",
        "aria-label": i18n("Look up identifier"), title: i18n("Look up identifier")
    }, makeEl(document, "i", { class: "fa-solid fa-magnifying-glass", "aria-hidden": "true" }))
    const refLabelRow = makeEl(document, "div", { class: "d-flex justify-content-between align-items-center" },
        label(document, i18n, refLabel, true, xrefInput), lookupBtn)

    const kind = () => (kindStd.checked ? "std" : kindPublic.checked ? "public" : "media")
    // each (label + input) is wrapped so the WHOLE field hides on a type
    // switch; width/height/classes only apply to the enhanced (media/public)
    // <img> - the plain "std" <img> fallback (LeImageRenderer) ignores them
    const mediaField = makeEl(document, "div", {},
        refLabelRow, identWrap,
        label(document, i18n, "Image #", false, imgInput), imgInput)
    const pubField = makeEl(document, "div", { hidden: true },
        label(document, i18n, "Relative path", true, relpathInput), relpathInput)
    const stdField = makeEl(document, "div", { hidden: true },
        label(document, i18n, "Plain URL", true, stdInput), stdInput)
    const dimFields = makeEl(document, "div", {},
        label(document, i18n, "Width", false, wInput), wInput,
        label(document, i18n, "Height", false, hInput), hInput,
        label(document, i18n, "CSS classes (space-separated)", false, cnameInput), cnameInput)
    const sync = () => {
        const k = kind()
        mediaField.hidden = k !== "media"
        pubField.hidden = k !== "public"
        stdField.hidden = k !== "std"
        dimFields.hidden = k === "std"
    }
    for (const r of [kindMedia, kindPublic, kindStd]) r.addEventListener("change", sync)
    xrefInput.addEventListener("blur", () => { xrefInput.value = normalizeId(xrefInput.value) })

    container.append(
        label(document, i18n, "Alt text", true, altInput), altInput,
        makeEl(document, "div", { role: "radiogroup", "aria-label": i18n("Image source") },
            makeEl(document, "label", { class: "form-check" }, kindMedia, makeEl(document, "span", { text: i18n("GEDCOM Media") })),
            makeEl(document, "label", { class: "form-check" }, kindPublic, makeEl(document, "span", { text: i18n("Public file (relative path)") })),
            makeEl(document, "label", { class: "form-check" }, kindStd, makeEl(document, "span", { text: i18n("Standard (URL)") }))
        ),
        mediaField,
        pubField,
        stdField,
        dimFields,
        label(document, i18n, "Title", false, titleInput), titleInput,
        makeEl(document, "div", { class: "form-text", text: i18n("Fields marked with * are required") })
    )

    // attached AFTER the input is in the DOM (it appends its dropdown + hint
    // to the input's parent = the media field)
    // mirror the picker resolution into the id switch (same as the wt row)
    const applyMediaState = (r) => idSwitch.reflect(r)
    const mediaPicker = attachRefPicker({
        document, input: xrefInput, i18n,
        fetcher: (q, { id } = {}) => fetchRefList(document, cfg.media_list, cfg.tree, cfg.tree, cfg.urlmode, {
            ...(id !== undefined ? { id } : { q })
        }),
        onSelect: applyMediaState,
        onResolveState: applyMediaState
    })
    lookupBtn.addEventListener("click", () => { if (mediaPicker) mediaPicker.lookup() })

    if (existing) {
        altInput.value = existing.alt
        titleInput.value = existing.title
        const ih = parseImageHref(existing.url)
        if (ih) {
            if (ih.kind === "public") {
                kindPublic.checked = true; kindMedia.checked = false; kindStd.checked = false
                relpathInput.value = ih.relpath
            } else if (ih.kind === "std") {
                kindStd.checked = true; kindMedia.checked = false; kindPublic.checked = false
                stdInput.value = ih.url
            } else {
                xrefInput.value = ih.xref
                imgInput.value = ih.img
            }
            sync()
            if (ih.kind !== "std") {
                wInput.value = ih.w
                hInput.value = ih.h
                cnameInput.value = ih.cname
            }
        }
    }

    // resolve-on-open: check a prefilled media XREF/UID (async, non-blocking)
    mediaPicker.resolve()

    return () => {
        const k = kind()
        const id = k === "public" ? relpathInput.value : k === "std" ? stdInput.value : xrefInput.value
        if (!id || !id.trim()) return null
        const mediaId = idSwitch.chosen(normalizeId(xrefInput.value))
        const href = buildImageHref({
            kind: k, xref: mediaId, relpath: relpathInput.value, url: stdInput.value,
            w: wInput.value.trim(), h: hInput.value.trim(), cname: cnameInput.value.trim(),
            img: imgInput.value.trim()
        })
        const title = titleInput.value.trim()
        return `![${altInput.value}](${href}${title ? ` "${title}"` : ""})`
    }
}

/**
 * Open the shared reference dialog (link or image), pre-filling from the
 * current selection when it is an existing Markdown link/image. On OK the
 * produced Markdown replaces the captured selection region (or is inserted at
 * the caret when nothing is selected).
 *
 * @param {{document: Document, editor: object, cfg: object, kind: "link"|"image"}} ctx
 */
export function openRefDialog({ document, editor, cfg, kind }) {
    // bind to cfg: the i18n method reads `this.I18N`, so extracting it bare would
    // lose the receiver and throw "can't access property I18N, this is undefined"
    const i18n = cfg.i18n.bind(cfg)

    const focus = editor.getSelection(false) || editor.getSelection()
    const anchor = editor.getSelection(true) || focus

    // detect a reference to edit: (1) caret/selection inside a
    // "[text](href)"/"![alt](url)" on the current line, else (2) the selection
    // itself. The replace range spans the detected reference (repAnchor/repFocus).
    const line = (anchor && editor.lines && editor.lines[anchor.row]) || ""
    let existing = null
    let repAnchor = anchor
    let repFocus = focus
    let effectiveKind = kind
    if (anchor) {
        const at = findRefAt(line, anchor.col) || findRefAt(line, focus.col)
        if (at) {
            // (1) auto-switch: the reference's own type wins over the clicked
            // command (caret on an image + "insert link" -> edit the image)
            effectiveKind = at.full.startsWith("!") ? "image" : "link"
            const parsed = effectiveKind === "image" ? parseImageSelection(at.full) : parseLinkSelection(at.full)
            if (parsed) {
                existing = parsed
                repAnchor = { row: anchor.row, col: at.start }
                repFocus = { row: anchor.row, col: at.end }
            }
        }
        if (!existing && anchor.row === focus.row) {
            const selText = line.slice(Math.min(anchor.col, focus.col), Math.max(anchor.col, focus.col))
            const parsed = kind === "link" ? parseLinkSelection(selText) : parseImageSelection(selText)
            if (parsed) existing = parsed
        }
    }

    const body = makeEl(document, "div", { class: "wt-ref-dialog__body" })
    const read = effectiveKind === "image"
        ? buildImageForm(document, i18n, body, cfg, existing)
        : buildLinkForm(document, i18n, body, cfg, existing)

    const title = effectiveKind === "image"
        ? i18n(existing ? "Edit image reference" : "Insert image")
        : i18n(existing ? "Edit link reference" : "Insert link")
    const okBtn = makeEl(document, "button", { type: "button", class: "btn btn-primary", text: i18n("Insert") })
    const cancelBtn = makeEl(document, "button", { type: "button", class: "btn btn-secondary", text: i18n("Cancel") })
    const backdrop = makeEl(document, "div", { class: "wt-ref-backdrop" })
    const root = makeEl(document, "div", { class: "wt-ref-dialog", role: "dialog", "aria-modal": "true", "aria-label": title },
        makeEl(document, "div", { class: "wt-ref-dialog__title", text: title }),
        body,
        makeEl(document, "div", { class: "wt-ref-dialog__actions" }, okBtn, cancelBtn)
    )

    // mount into the editor's own modal (robust for nested modals), else body
    const host = (editor.e && editor.e.closest(".modal")) || document.body
    host.append(backdrop, root)

    // webtrees 2.3 leaves the host (the editor's modal) scrollable behind the
    // fixed backdrop - lock it while the dialog is open, restore it on close
    const prevOverflow = host.style.overflow
    host.style.overflow = "hidden"

    let closed = false
    const remove = (restoreCaret = true) => {
        if (closed) return
        closed = true
        document.removeEventListener("keydown", onKey, true)
        backdrop.remove()
        root.remove()
        host.style.overflow = prevOverflow
        if (editor.e && editor.e.focus) editor.e.focus()
        // when nothing was inserted, the caret must go back to where it was
        // before the dialog opened: the dialog's input held the selection the
        // whole time, so merely focusing the editor would collapse the caret
        // to the top of the document. Restore it from the position captured on
        // open (not via restoreLastSelection, whose state is clobbered by that
        // very focus-collapse). On a successful insert the paste already set
        // the caret, so it is left untouched.
        if (restoreCaret && editor.setSelection) editor.setSelection(focus, anchor)
    }
    const onKey = (e) => {
        if (e.key === "Escape") {
            e.stopPropagation()
            remove()
        }
    }
    document.addEventListener("keydown", onKey, true)
    backdrop.addEventListener("click", () => remove())
    cancelBtn.addEventListener("click", () => remove())
    okBtn.addEventListener("click", () => {
        const md = read()
        const didPaste = md != null && repAnchor && repFocus
        if (didPaste) editor.paste(md, repAnchor, repFocus)
        remove(!didPaste)
    })

    const first = root.querySelector("input, select, textarea")
    if (first) first.focus()
}
