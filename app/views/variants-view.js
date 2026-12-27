// Texts with more than one recording. The user listens, and keeps one, keeps them all, or deletes some.
import { CHANGE_NAMES } from '../config.js'
import { keepBoth, pickVariants, state } from '../state.js'

export default {
  data: () => ({ state, search: '', showKept: false, ticked: [], expanded: '', asking: false, sending: false }),
  computed: {
    open() { return state.variants.filter(({ keptBoth }) => !keptBoth) },
    kept() { return state.variants.filter(({ keptBoth }) => keptBoth) },
    shown() {
      const wanted = this.search.trim().toLowerCase()
      return (this.showKept ? this.kept : this.open).filter(({ title, documents }) => `${title} ${documents}`.toLowerCase().includes(wanted))
    },
    groups() { return [...Map.groupBy(this.shown, ({ documents }) => documents)] },
    chosen() { return this.shown.filter(({ key }) => this.ticked.includes(key)) },
    newestPicks() {
      return this.chosen.flatMap(({ recordings }) => {
        const keep = recordings.find(({ inOwnVoice }) => inOwnVoice)
        return keep ? [{ keep, drop: recordings.filter((one) => one !== keep) }] : []
      })
    },
    toDelete() { return this.newestPicks.reduce((sum, { drop }) => sum + drop.length, 0) },
    locked() { return this.sending || Boolean(state.busyWith) },
  },
  watch: {
    chosen() { this.asking = false },
    showKept() { this.ticked = [] },
  },
  methods: {
    about({ voice, made, change }, index) {
      const date = new Date(made).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      return [voice, date, index ? '' : 'newest', CHANGE_NAMES[change]].filter(Boolean).join(', ')
    },
    allTicked(variants) { return variants.length > 0 && variants.every(({ key }) => this.ticked.includes(key)) },
    tickAll(variants, wanted) {
      const keys = variants.map(({ key }) => key)
      this.ticked = [...this.ticked.filter((key) => !keys.includes(key)), ...(wanted ? keys : [])]
    },
    async pick(picks) {
      this.sending = true
      await pickVariants(picks)
      this.sending = this.asking = false
    },
    keepOnly({ recordings }, keep) { return this.pick([{ keep, drop: recordings.filter((one) => one !== keep) }]) },
    remove(recording) { return this.pick([{ drop: [recording] }]) },
    leave(variants, wanted) { keepBoth(variants, wanted); this.ticked = [] },
  },
  template: /* html */ `
  <div class="view view--single">
    <section class="panel variants" aria-label="Variants">
      <header class="panel__head">
        <label class="check"><input type="checkbox" :checked="allTicked(shown)" :disabled="!shown.length" @change="tickAll(shown, $event.target.checked)"> Select all shown</label>
        <div class="segments" role="group" aria-label="Show">
          <button type="button" :aria-pressed="!showKept" @click="showKept = false">To decide <span class="count">{{ open.length }}</span></button>
          <button type="button" :aria-pressed="showKept" @click="showKept = true">Keeping all <span class="count">{{ kept.length }}</span></button>
        </div>
        <input v-model="search" class="scripts__search" type="search" placeholder="Find a title or document" aria-label="Find a title or document">
      </header>
      <div class="scripts__list">
        <section v-for="[documents, members] in groups" :key="documents">
          <h3 class="group">
            <label class="check"><input type="checkbox" :checked="allTicked(members)" :aria-label="'Select all in ' + documents" @change="tickAll(members, $event.target.checked)"> {{ documents }}</label>
            <span class="count">{{ members.length }}</span>
          </h3>
          <ul>
            <li v-for="variant in members" :key="variant.key" class="script variant">
              <div class="script__row">
                <input v-model="ticked" type="checkbox" :value="variant.key" :aria-label="'Select ' + variant.title">
                <button type="button" class="script__title" :aria-expanded="expanded === variant.key" @click="expanded = expanded === variant.key ? '' : variant.key">{{ variant.title }}</button>
                <button type="button" class="link" @click="leave([variant], !showKept)">{{ showKept ? 'Decide again' : 'Keep all' }}</button>
              </div>
              <ul class="variant__recordings">
                <li v-for="(recording, index) in variant.recordings" :key="recording.file" class="variant__recording">
                  <play-button :track="recording" :title="variant.title" :voice="recording.voice || recording.document">Play</play-button>
                  <span class="variant__about">{{ recording.document }} <span class="soft">{{ about(recording, index) }}</span></span>
                  <button v-if="recording.inOwnVoice" type="button" class="key key--small" :disabled="locked" :aria-label="'Keep only ' + recording.document + ', ' + about(recording, index)" @click="keepOnly(variant, recording)">Keep only this</button>
                  <button type="button" class="link" :disabled="locked" :aria-label="'Delete ' + recording.document + ', ' + about(recording, index)" @click="remove(recording)">Delete</button>
                </li>
              </ul>
              <div v-if="expanded === variant.key" class="script__detail">
                <p v-if="variant.direction" class="soft">Direction: {{ variant.direction }}</p>
                <p class="script__text">{{ variant.text }}</p>
              </div>
            </li>
          </ul>
        </section>
        <p v-if="!shown.length" class="empty">{{ search ? 'Nothing has this in its title or document.' : showKept ? 'Texts where you keep every recording are listed here.' : 'No text has more than one recording to decide on.' }}</p>
      </div>
      <footer v-if="chosen.length" class="actions">
        <template v-if="asking">
          <button type="button" class="key key--hot" :disabled="locked" @click="pick(newestPicks)">Yes, delete {{ toDelete }}</button>
          <button type="button" class="key" @click="asking = false">Cancel</button>
          <span>The newest of {{ newestPicks.length }} {{ newestPicks.length > 1 ? 'texts stay' : 'text stays' }}. {{ toDelete }} older {{ toDelete > 1 ? 'recordings are' : 'recording is' }} deleted.</span>
        </template>
        <template v-else>
          <button v-if="!showKept" type="button" class="key key--hot" :disabled="locked || !newestPicks.length" @click="asking = true">Keep only the newest</button>
          <button type="button" class="key" @click="leave(chosen, !showKept)">{{ showKept ? 'Decide again' : 'Keep all recordings' }}</button>
          <span class="soft">{{ chosen.length }} selected</span>
          <button type="button" class="link actions__end" @click="ticked = []">Clear selection</button>
        </template>
      </footer>
    </section>
  </div>`,
}
