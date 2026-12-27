import { CHANGE_NAMES } from '../config.js'
import { wordDiff } from '../diff.js'

const oneLine = (text) => text.replace(/\s+/g, ' ').trim()

// Every recording of a script, in any document, and what it speaks next to what the script says now.
export default {
  props: ['script'],
  computed: {
    recordings() {
      return this.script.versions.map((version) => ({
        ...version,
        voice: version.voice || this.script.asked,
        about: [version.voice || this.script.asked, this.dateOf(version.made), CHANGE_NAMES[version.change], version.onCard && 'on the SD card'].filter(Boolean).join(', '),
        differences: version.spoken ? this.differencesOf(version) : [],
        // The recording behind a note in the row. Its differences are open from the start.
        inRow: this.script.tracks.some(({ file }) => file === version.file),
      }))
    },
  },
  methods: {
    dateOf: (made) => new Date(made).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    differencesOf({ change, spoken }) {
      const { direction, text } = this.script
      const found = []
      if (oneLine(spoken.direction) !== oneLine(direction)) found.push({ name: 'Direction', ...wordDiff(spoken.direction, direction) })
      if (change === 'words') found.push({ name: 'Text', ...wordDiff(spoken.text, text) })
      return found
    },
  },
  template: /* html */ `
  <div class="recordings">
    <h3>Recordings</h3>
    <ul>
      <li v-for="recording in recordings" :key="recording.file">
        <div class="recordings__row">
          <play-button :track="recording" :title="script.title" :voice="recording.document">Play</play-button>
          <span>{{ recording.document }}</span><span class="soft">{{ recording.about }}</span>
        </div>
        <details v-if="recording.differences.length" :open="recording.inRow">
          <summary>What changed</summary>
          <div v-for="{ name, before, after } in recording.differences" :key="name" class="recordings__diff">
            <div v-for="side in [{ label: name + ' in this recording', pieces: before, tag: 'del' }, { label: name + ' now', pieces: after, tag: 'ins' }]" :key="side.tag">
              <span class="soft">{{ side.label }}</span>
              <p class="script__text"><template v-for="piece in side.pieces"><component :is="side.tag" v-if="piece.changed">{{ piece.text }}</component><template v-else>{{ piece.text }}</template></template><template v-if="!side.pieces.length">None</template></p>
            </div>
          </div>
        </details>
      </li>
    </ul>
  </div>`,
}
