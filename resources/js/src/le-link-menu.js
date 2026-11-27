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

/**
 * Build a JSON-safe menu of LE link targets from the (already resolved)
 * target config produced by getLETargetCfg(). The "wt" (webtrees
 * cross-reference) entry is flagged and carries the record-type list so the
 * reference dialog can offer it. Pure - no DOM, no imports.
 *
 * @param {Record<string, {name?: string, help?: Array<{e?: string, d?: string}>}>} targetCfg
 * @param {Record<string, string>} rectypes
 * @returns {Array<{key: string, name: string, example: string, desc: string, help: Array<{e: string, n: string}>, isWt: boolean, recTypes: Record<string, string>|null}>}
 */
export function buildLinkMenu(targetCfg, rectypes) {
    return Object.entries(targetCfg).map(([key, c]) => {
        const h = (c.help && c.help[0]) || {}
        return {
            key,
            name: (c.name || key).replace(/ - \$ID$/i, '').replace(/%s/g, '').replace(/ {2,}/g, ' '), // remove placeholder %s and suffix " - $ID"
            example: h.e || '',
            desc: h.n || '',
            help: Array.isArray(c.help) ? c.help.map(x => ({ e: x.e || '', n: x.n || '' })) : [],
            isWt: key === 'wt',
            recTypes: key === 'wt' ? rectypes : null
        }
    })
}
