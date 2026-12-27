import { CHANGE_NAMES, STATE_NAMES } from '../config.js'
import { copyToDraft } from '../state.js'
import RecordingList from './recording-list.js'

// One script as a row that opens. Slots: start (before the light), actions (after the recordings).
export default {
  components: { RecordingList },
  props: ['script', 'expanded'],
  emits: ['toggle'],
  computed: {
    note() {
      const { state, problem, cutOff } = this.script
      if (cutOff) return `Text is cut off at "${cutOff.slice(-40)}"`
      return state === 'failed' && problem ? `Failed: ${problem}` : STATE_NAMES[state]
    },
    cardPlace() {
      const { group, file, older, folder } = this.script.card
      if (file) return `${older ? 'an older version is at' : 'at'} ${file}`
      return folder ? `not there yet, goes to ${folder}` : `no folder for the group "${group}"`
    },
  },
  methods: {
    copyToDraft,
    // The older text of its own voice is already in the note.
    changeOf({ voice, change }) { return change && !(change === 'words' && voice === this.script.voice) ? `, ${CHANGE_NAMES[change]}` : '' },
  },
  template: /* html */ `
  <li class="script" :class="{ 'is-open': expanded }">
    <div class="script__row">
      <slot name="start"></slot>
      <status-light :state="script.state" />
      <button type="button" class="script__title" :aria-expanded="expanded" @click="$emit('toggle')">{{ script.title }}</button>
      <span class="script__note" :class="['script__note--' + script.state, { 'sr-only': script.state === 'done' }]">{{ note }}</span>
      <span class="script__actions">
        <play-button v-for="track in script.tracks" :key="track.voice" :track="track" :title="script.title" :voice="track.voice || script.asked">{{ track.voice || script.asked }}{{ changeOf(track) }}</play-button>
        <slot name="actions"></slot>
      </span>
    </div>
    <div v-if="expanded" class="script__detail">
      <p v-if="script.state === 'review'" class="notice">{{ script.problem }}. Decide under <a href="#review">Review</a>.</p>
      <p v-if="script.direction" class="soft">Direction: {{ script.direction }}</p>
      <p class="script__text">{{ script.text }}</p>
      <p v-if="script.card" class="soft">SD card: {{ cardPlace }}</p>
      <p><button type="button" class="key key--small" @click="copyToDraft(script)">Make a variation</button></p>
      <recording-list v-if="script.versions.length" :script="script" />
    </div>
  </li>`,
}
