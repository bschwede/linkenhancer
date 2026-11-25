// Pure MediaWiki reference parser, shared by the `wp` and `gw` link targets.
//
// A ref is a `|`-separated list of segments. Each segment is either an ID
// component (`curid:N`, `oldid:N`, `diff:N[.M]`) or a title fragment. All
// title fragments are joined back with `|` (in order) so that titles that
// themselves contain `|` survive (Join-non-ID rule). The `diff:` pair uses
// `.` as its separator to keep `|` free for the component list.
//
// Returns null for an empty ref or an invalid `kind:` component; otherwise
// one of:
//   { idish: false, titleValue }            -> no ID, legacy title mode
//   { idish: true, title, query, label }    -> at least one ID component

const ID_SEGMENTS = [
    { name: 'curid', re: /^curid:(\d+)$/ },
    { name: 'oldid', re: /^oldid:(\d+)$/ },
    { name: 'diff', re: /^diff:(\d+)$/ },
    { name: 'diff', re: /^diff:(\d+)\.(\d+)$/ },
];

const ID_PREFIX = /^(curid|oldid|diff):/;

// base = prefix for both the legacy title path ("…/wiki/Title") and the
//        ID/query path ("…/wiki/?curid=N"); both routes to index.php
// i18n = the caller's i18n() for the syntax-error message
export const mediawikiHandle = ({ base, title, ref, i18n }) => {
    let target = mediawikiTarget({ ref });
    if (!target) {
        return { url: '', title: title + ' - ' + i18n('syntax error') + '!' };
    }
    // $ID resolves to the readable label (id access) or the title itself
    // (legacy access); resolved here so the raw option (e.g. "de/Title")
    // never leaks into the title via the processor's fallback replace.
    const label = target.idish ? target.label : target.titleValue;
    const resolvedTitle = title.replace(/\$ID/gi, label);
    if (!target.idish) { // legacy title path
        return { url: base + encodeURIComponent(target.titleValue), title: resolvedTitle };
    }
    return { url: base + '?' + target.query, title: resolvedTitle };
}

export const mediawikiTarget = ({ ref }) => {
    const s = String(ref ?? '').trim();
    if (!s) return null;

    const titleParts = [];
    const query = [];

    for (const segment of s.split('|')) {
        let matched = false;
        for (const { name, re } of ID_SEGMENTS) {
            const m = segment.match(re);
            if (m) {
                // query uses the encoded form for the URL; label keeps the
                // original readable form (e.g. diff=111.222 vs diff=111%7C222)
                query.push(m[2] !== undefined
                    ? { query: `${name}=${m[1]}%7C${m[2]}`, label: `${name}=${m[1]}.${m[2]}` }
                    : { query: `${name}=${m[1]}`, label: `${name}=${m[1]}` });
                matched = true;
                break;
            }
        }
        if (matched) continue;
        if (ID_PREFIX.test(segment)) return null; // kind: token with an invalid value
        titleParts.push(segment);
    }

    const title = titleParts.join('|');

    if (!query.length) {
        if (!title) return null;
        return { idish: false, titleValue: title };
    }

    return {
        idish: true,
        title,
        query: query.map(c => c.query).join('&'),
        label: title || query.map(c => c.label).join(', '),
    };
};
