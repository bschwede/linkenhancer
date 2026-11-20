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

import { parseCrossReferenceLink, getLErecTypes } from "./le-xref-parser.js"

/**
 * Strip surrounding @-wrapping and whitespace from an ID pasted from the
 * xref-overview (which copies "@REF@"/"@UID@") or typed bare. Idempotent: a
 * bare ID is returned unchanged.
 *
 * @param {string} value
 * @returns {string}
 */
export function normalizeId(value) {
    return String(value ?? "").trim().replace(/^@+/, "").replace(/@+$/, "")
}

/**
 * Build the "wt" (webtrees cross-reference) target value:
 * [type]@XREF@[newtree][+dia]. An empty "letter" yields the letter-less form
 * "@XREF@". "dia" is encoded as "+dia" (URL-decodes to a space, which the LE
 * xref parser recognises as "open the record dialog").
 *
 * @param {{letter?: string, xref?: string, newtree?: string, dia?: boolean}} v
 * @returns {string}
 */
export function buildWtValue({ letter = "", xref = "", newtree = "", dia = false } = {}) {
    const x = normalizeId(xref)
    return `${letter}@${x}@${String(newtree).trim()}${dia ? "+dia" : ""}`
}

/**
 * Build an enhanced "#@key=value&..." href from an ordered list of
 * {key, value} pairs. There is no trailing delimiter - the "@XREF@" wrappers
 * inside a "wt" value are part of the value, not the fragment.
 *
 * @param {Array<{key: string, value: string}>} pairs
 * @returns {string}
 */
export function buildEnhancedHref(pairs) {
    return `#@${pairs.map(p => `${p.key}=${p.value}`).join("&")}`
}

/**
 * A plain (non-enhanced) URL href, optionally with a Markdown link title:
 * "url" or 'url "title"'.
 *
 * @param {string} url
 * @param {string} [title]
 * @returns {string}
 */
export function buildPlainHref(url, title = "") {
    const u = String(url).trim()
    return u + (title ? ` "${title}"` : "")
}

/**
 * Split a Markdown link/image destination that may carry a trailing title:
 * 'url "title"' / "url 'title'" / 'url (title)' -> {url, title}. A bare URL
 * yields an empty title.
 *
 * @param {string} destTitle
 * @returns {{url: string, title: string}}
 */
export function splitLinkDest(destTitle) {
    const s = String(destTitle ?? "").trim()
    const m = s.match(/^(.*?)\s+(?:"([^"]*)"|'([^']*)'|\(([^()]*)\))\s*$/)
    if (m) return { url: m[1].trim(), title: m[2] ?? m[3] ?? m[4] ?? "" }
    return { url: s, title: "" }
}

/**
 * Parse a Markdown link "[text](href)" selection.
 *
 * @param {string} sel
 * @returns {{text: string, href: string} | null}
 */
export function parseLinkSelection(sel) {
    const m = String(sel ?? "").match(/^\[([^\]]*)\]\(([^)]*)\)\s*$/)
    return m ? { text: m[1], href: m[2] } : null
}

/**
 * Parse an enhanced "#@..." href into [{key, value}]. Values are URL-decoded
 * (so a "+dia" becomes " dia"), matching what the LE processor and
 * parseCrossReferenceLink() expect. Returns null if not an enhanced href.
 *
 * @param {string} href
 * @returns {Array<{key: string, value: string}> | null}
 */
export function parseEnhancedHref(href) {
    if (typeof href !== "string" || !href.startsWith("#@")) return null
    const pairs = []
    new URLSearchParams(href.slice(2)).forEach((value, key) => pairs.push({ key, value }))
    return pairs
}

/**
 * Decompose a "wt" href value ("[type]@XREF@[tree] dia") into its fields for
 * pre-filling the dialog when editing an existing link.
 *
 * @param {string} value
 * @returns {{type: string, xref: string, newtree: string, dia: boolean} | null}
 */
export function parseWtValue(value) {
    return parseCrossReferenceLink(value, getLErecTypes())
}

/**
 * Parse a Markdown image "![alt](url \"title\")" selection.
 *
 * @param {string} sel
 * @returns {{alt: string, url: string, title: string} | null}
 */
export function parseImageSelection(sel) {
    const m = String(sel ?? "").match(/^!\[([^\]]*)\]\((.+)\)\s*$/)
    if (!m) return null
    let body = m[2]
    let title = ""
    const t = body.match(/\s+"([^"]*)"\s*$/)
    if (t) {
        title = t[1]
        body = body.slice(0, body.length - t[0].length)
    }
    return { alt: m[1], url: body.trim(), title }
}

/**
 * Parse an image href into fields for pre-filling. An enhanced href is
 * "#@id=@XREF@&w=..&h=..&cname=.." (kind "media") or "#@public=relpath&..."
 * (kind "public"); any other (plain) URL is kind "std" (a standard image URL,
 * rendered as a plain <img> by LeImageRenderer).
 *
 * @param {string} url
 * @returns {{kind: string, xref: string, relpath: string, url: string, w: string, h: string, cname: string, img: string} | null}
 */
export function parseImageHref(url) {
    if (typeof url !== "string") return null
    const u = url.trim()
    if (!u.startsWith("#@")) return { kind: "std", xref: "", relpath: "", url: u, w: "", h: "", cname: "", img: "" }
    const params = new URLSearchParams(u.slice(2))
    const out = { kind: "media", xref: "", relpath: "", url: "", w: "", h: "", cname: "", img: "" }
    const id = params.get("id")
    if (id) out.xref = normalizeId(id)
    const pub = params.get("public")
    if (pub) {
        out.kind = "public"
        out.relpath = pub
    }
    out.w = params.get("w") || ""
    out.h = params.get("h") || ""
    out.cname = params.get("cname") || ""
    out.img = params.get("img") || ""
    return out
}

/**
 * Build an image href: "#@id=@XREF@[&img=N]&w=..&h=..&cname=..",
 * "#@public=relpath&...", or a plain "url" (kind "std"). "img" is the 1-based
 * index of the media object's image; 1 is the default and is omitted.
 *
 * @param {{kind?: string, xref?: string, relpath?: string, url?: string, w?: string, h?: string, cname?: string, img?: string|number}} v
 * @returns {string}
 */
export function buildImageHref({ kind = "media", xref = "", relpath = "", url = "", w = "", h = "", cname = "", img = "" } = {}) {
    if (kind === "std") return String(url).trim()
    const parts = []
    if (kind === "public") {
        parts.push(`public=${relpath.trim()}`)
    } else {
        parts.push(`id=@${normalizeId(xref)}@`)
        if (Number(img) >= 2) parts.push(`img=${Number(img)}`)
    }
    if (w) parts.push(`w=${w}`)
    if (h) parts.push(`h=${h}`)
    if (cname) parts.push(`cname=${encodeURIComponent(cname.trim())}`)
    return `#@${parts.join("&")}`
}
