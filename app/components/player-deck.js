import { audioUrl } from '../api.js'
import { state } from '../state.js'
import { applySpeed, keepSpeed } from './speed-slider.js'

export default {
  data: () => ({ state }),
  computed: {
    url() { return audioUrl(state.playing) },
    fileName() { return state.playing.file.split(/[\\/]/).pop() },
  },
  watch: {
    'state.speed'() { applySpeed(this.$refs.audio) },
    'state.playing': {
      flush: 'post', // the player is on the page only after the first track was chosen
      handler() {
        this.$refs.audio.src = this.url
        applySpeed(this.$refs.audio)
        this.$refs.audio.play().catch(() => {}) // failed() tells why
      },
    },
  },
  methods: { applySpeed, keepSpeed, failed() { state.error = `"${state.playing.title}" could not be played. The file may have been replaced, reload the page` } },
  template: /* html */ `
  <footer v-if="state.playing" class="deck">
    <div class="deck__track"><strong>{{ state.playing.title }}</strong><span class="soft">{{ state.playing.voice }}</span></div>
    <audio ref="audio" controls @loadedmetadata="applySpeed($refs.audio)" @ratechange="keepSpeed($refs.audio)" @error="failed"></audio>
    <a class="key key--small" :href="url" :download="fileName">Save</a>
  </footer>`,
}
