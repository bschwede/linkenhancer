import TinyMDE from "tiny-markdown-editor"
import TurndownService from "turndown"

const turndownService = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'indented',
    bulletListMarker: '-',
    emphasisDelimiter: '*'
});

function normalizePlainMarkdown(text) {
    return text
        .replace(/\r\n/g, '\n')
        .replace(/[\t]+/g, '  ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/^[\s]*[•◦‣–—]\s+/gm, '- ')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]+$/gm, '')
        .trim();
}

export function createCommandBar(editor, cfg, showHelp) {

    const el = document.createElement("div")

    // navigator.clipboard only exists in secure contexts (HTTPS/localhost) and
    // read() is less widely supported than readText() - only insert the buttons
    // when the required API is actually available.
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : null
    const canPasteFlat = !!(clipboard && typeof clipboard.readText === "function")
    const canPasteMd = !!(clipboard && typeof clipboard.read === "function")

    let commands = [

        { name: "bold", title: cfg.i18n('bold') },
        { name: "italic", title: cfg.i18n('italic') },

        ...(cfg.ext && cfg.ext_strike
            ? [{ name: "strikethrough", title: cfg.i18n('strikethrough') }]
            : []),

        { name: "code", title: cfg.i18n("format as code") },
    ];

    if (cfg.ext && cfg.ext_mark) { // HighlightExtension is shipped with CommonMark 2.8.0 and available in webtrees 2.2.5
        commands.push(
            {
                name: 'highlight',
                title: cfg.i18n('highlight'),
                action: editor => {
                    if (editor.isInlineFormattingAllowed()) editor.wrapSelection("==", "==");
                },
                enabled: editor => editor.isInlineFormattingAllowed() ? false : null,
                //material-symbols:format-ink-highlighter-sharp
                innerHTML: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M2 24v-4h20v4zm1.5-6l3.15-3.15l-.75-.725V12.7L10.6 8l5.4 5.425l-4.7 4.675H9.9l-.75-.75l-.65.65zM12 6.575l5.425-5.4l5.4 5.425l-5.4 5.4z"/></svg>',
            }
        );
    }    

    commands.push(
        "|",

        { name: "h1", title: cfg.i18n("Level 1 heading") },
        { name: "ul", title: cfg.i18n("Bulleted list") },
        { name: "ol", title: cfg.i18n("Numbered list") },
        { name: "blockquote", title: cfg.i18n('quote') },

        "|",

        {
            name: "insertLink",
            title: cfg.i18n("Insert link"),
            action: e => {
                let dest = prompt(cfg.i18n("Link destination"))
                if (!dest && cfg.href) dest = "#@wt=@@"
                e.wrapSelection("[", `](${dest})`)
            }
        },

        {
            name: 'insertImage',
            title: cfg.i18n('Insert image'),
            action: editor => {
                let dest = cfg.src ? "#@id=@@" : '';
                editor.wrapSelection('![', `](${dest})`);
            }
        },
        {
            name: 'insertTable',
            title: cfg.i18n('Insert table'),
            action: editor => {
                const getTabRow = (cols, cellvalue) => ['', Array.from({ length: cols }, () => cellvalue).join('|'), ''].join('|');
                let colsNrows = window.prompt(cfg.i18n('queryTableCnR'));
                if (!colsNrows) return;
                let cols = 3;
                let rows = 2;
                let markup = '';
                let m = colsNrows.trim().match(/^(\d+)[, ]+(\d+)/)
                if (m) {
                    cols = m[1];
                    rows = m[2];
                }
                rows = rows < 2 ? 2 : rows;
                for (let i = 0; i <= rows; i++) { // one more for second row with dashes
                    markup += getTabRow(cols, (i == 1 ? '-' : ' ').repeat(3)) + '\n';
                }
                editor.paste(markup);
            },
            //material-symbols:table-outline-sharp
            innerHTML: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M3 21V3h18v18zm8-6H5v4h6zm2 0v4h6v-4zm-2-2V9H5v4zm2 0h6V9h-6zM5 7h14V5H5z"/></svg>'
        },
        { name: 'hr', title: cfg.i18n('hr') },
        ...(canPasteFlat ? [
            {
                name: 'pasteFlat',
                title: cfg.i18n('paste flat'),
                hotkey: 'Ctrl-Shift-V',
                action: async editor => {
                    try {
                        const text = await navigator.clipboard.readText();
                        if (!text) return;
                        const flat = text.replace(/[\r\n]+/g, ' ').replace(/ +/g, ' ').trim();
                        if (flat) editor.paste(flat);
                    } catch (e) {
                        console.warn('LE: pasteFlat failed', e);
                    }
                },
                innerHTML: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M19 2h-4.18C14.4.84 13.3 0 12 0c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm2 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V6h10v2z"/></svg>'
            }
        ] : []),
        ...(canPasteMd ? [
            {
                name: 'pasteMd',
                title: cfg.i18n('paste markdown'),
                hotkey: 'Ctrl-Mod2-V',
                action: async editor => {
                    try {
                        const items = await navigator.clipboard.read();
                        let md = '';
                        for (const item of items) {
                            if (item.types.includes('text/html')) {
                                const blob = await item.getType('text/html');
                                const html = await blob.text();
                                md = turndownService.turndown(html);
                            } else if (item.types.includes('text/plain')) {
                                const blob = await item.getType('text/plain');
                                const text = await blob.text();
                                md = normalizePlainMarkdown(text);
                            }
                            if (md) break;
                        }
                        if (md) editor.paste(md);
                    } catch (e) {
                        console.warn('LE: pasteMd failed', e);
                    }
                },
                innerHTML: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="M19 2h-4.18C14.4.84 13.3 0 12 0c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm2 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V6h10v2zM13 14.5L14.25 14.5L15.25 16.5L16.25 14.5L17.5 14.5L17.5 20L16.25 20L16.25 16.5L15.25 18L14.25 16.5L14.25 20L13 20ZM20.3 20L21.5 18L20.7 18L20.7 15L19.9 15L19.9 18L19.1 18Z"/></svg>'
            }
        ] : []),
        '|',
        { name: 'undo', title: cfg.i18n('Undo') },
        { name: 'redo', title: cfg.i18n('Redo') },        
    );

    if (showHelp) {
        commands.push(
            '|',
            {
                name: 'modHelp',
                title: cfg.i18n('Help'),
                innerHTML: `<a href="#" data-bs-backdrop="static" data-bs-toggle="modal" data-bs-target="#wt-ajax-modal" data-wt-href="${cfg.helpmd_url ?? ''}"><b style="padding:0 3px;">?</b></a>`,
            }
        );
    }

    const bar = new TinyMDE.CommandBar({
        element: el,
        editor,
        commands
    })

    editor.e.parentNode.insertBefore(el, editor.e)

    return bar
}