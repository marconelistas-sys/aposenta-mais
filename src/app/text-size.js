// Text size chosen in the header. It belongs to this browser, not to the financial plan:
// it is never exported nor saved with the database copy. 1 is the default size of each screen
// width (--text-scale-base in tokens.css); print always uses 1.
export const textSizeKey = 'aposenta-plus-text-size-v1'
export const textSizes = Object.freeze([0.85, 1, 1.1, 1.25])
const defaultSize = 1

const storageOrNull = storage => { try { return storage ?? globalThis.localStorage ?? null } catch { return null } }

export function readTextSize(storage) {
  try {
    const saved = Number(storageOrNull(storage)?.getItem(textSizeKey))
    return textSizes.includes(saved) ? saved : defaultSize
  } catch { return defaultSize }
}

let current = readTextSize()
export const textSize = () => current
export const textSizeLabel = (size = current) => `${Math.round(size * 100)}%`
export const canChangeTextSize = (step, size = current) => Boolean(textSizes[textSizes.indexOf(size) + Math.sign(step)])

export function applyTextSize(root = document.documentElement) {
  root?.style.setProperty('--text-zoom', String(current))
}

// Moves one step. The choice still applies to the open page when it cannot be saved.
export function changeTextSize(step, storage) {
  if (!canChangeTextSize(step)) return false
  current = textSizes[textSizes.indexOf(current) + Math.sign(step)]
  try { storageOrNull(storage)?.setItem(textSizeKey, String(current)) } catch { /* Applies until reload. */ }
  return true
}

export function clearTextSize(storage) {
  current = defaultSize
  try { storageOrNull(storage)?.removeItem(textSizeKey) } catch { /* Nothing personal is stored here. */ }
}
