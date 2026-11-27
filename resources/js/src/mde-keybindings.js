const isMacLike = /(Mac|iPhone|iPod|iPad)/i.test(typeof navigator !== "undefined" ? navigator.platform : "");

/**
 * Binds Mod-Shift-2..6 (Ctrl on Win/Linux, Cmd on Mac) to heading levels 2..6 for a focused editor.
 *
 * TinyMDE's CommandBar always renders a visible button for every command and only registers a
 * hotkey as a side effect of a command being listed, so it cannot expose a hotkey without a button.
 * This handler therefore lives on the editor element itself - it only fires while that editor is
 * focused, and multiple editors on one page do not stack global document listeners - and it adds no
 * entries to the command bar.
 *
 * The action mirrors the CommandBar's own heading handling: it toggles the level and applies it only
 * when the current selection is not already that level (see CommandBar.handleClick and
 * Editor.setCommandState), keeping Ctrl-Shift-N consistent with the existing h1 default hotkey.
 */
export function attachHeadingHotkeys(editor) {
    if (!editor || !editor.e) return;

    const onKeydown = (e) => {
        const mod = isMacLike ? e.metaKey : e.ctrlKey;
        if (!mod || !e.shiftKey || e.altKey) return;
        const match = /^Digit([2-6])$/.exec(e.code);
        if (!match) return;

        e.preventDefault();
        const name = "h" + match[1];
        const state = editor.getCommandState();
        editor.setCommandState(name, !!(state && state[name] === false));
    };

    editor.e.addEventListener("keydown", onKeydown);
    editor.detachHeadingHotkeys = () => editor.e.removeEventListener("keydown", onKeydown);
}
