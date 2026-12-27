// Compares two texts word by word, for the page to show side by side. Spacing does not count.
const wordsOf = (text) => text.match(/\S+\s*/g) ?? []

// Returns { before, after }: each text in pieces of { text, changed }.
export function wordDiff(before, after) {
  const [a, b] = [wordsOf(before), wordsOf(after)]
  const same = (i, j) => a[i].trimEnd() === b[j].trimEnd()
  // Longest run of shared words, in order, from a[i] and b[j] to the end.
  const shared = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) shared[i][j] = same(i, j) ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1])
  }
  const pieces = { before: [], after: [] }
  const add = (list, text, changed) => {
    if (list.at(-1)?.changed === changed) list.at(-1).text += text
    else list.push({ text, changed })
  }
  let [i, j] = [0, 0]
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) { add(pieces.before, a[i++], false); add(pieces.after, b[j++], false) }
    else if (j === b.length || (i < a.length && shared[i + 1][j] >= shared[i][j + 1])) add(pieces.before, a[i++], true)
    else add(pieces.after, b[j++], true)
  }
  return pieces
}
