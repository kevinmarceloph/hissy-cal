// iOS Safari quirk: when focus moves to a freshly-focused empty <input> while the
// on-screen keyboard is already up (e.g. pressing Enter to create a new item), WebKit
// keeps the *previous* field's auto-capitalize/shift state, so the new item starts
// lowercase. Blurring then immediately refocusing in the same synchronous tick forces
// WebKit to start a fresh input session — it re-evaluates the (now empty, line-start)
// field and re-arms the shift key — while keeping the keyboard visible (iOS debounces
// the dismiss when focus returns in the same tick).
//
// The caller MUST suppress its onBlur-commit handler around this call (the programmatic
// blur fires a real focusout that would otherwise commit/unmount the row).
export function reArmIosAutocapitalize(input: HTMLInputElement) {
  input.blur()
  input.focus()
}
