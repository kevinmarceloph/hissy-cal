// iOS Safari quirk: when focus moves to a freshly-focused empty <input> while the
// on-screen keyboard is already up (e.g. pressing Enter to create a new item), WebKit
// keeps the *previous* field's auto-capitalize/shift state, so the new item starts
// lowercase. Manually typing a letter and deleting it re-arms the shift key (WebKit
// re-evaluates the now-empty field at line start). This reproduces that programmatically
// by pushing one character through WebKit's real editing pipeline — `execCommand`, which
// fires the same edit path as typing; plain `.value =` assignment does not and is ignored
// by the keyboard's shift model — then deleting it, leaving the input empty again.
export function reArmIosAutocapitalize(input: HTMLInputElement) {
  const doc = input.ownerDocument
  doc.execCommand('insertText', false, 'x')
  doc.execCommand('delete')
}
