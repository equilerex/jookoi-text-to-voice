// Pick scripts of one document and make their tracks.
import DocumentList from '../components/document-list.js'
import ScriptRow from '../components/script-row.js'
import { groupByCardFolder } from '../scripts.js'
import { deleteScripts, makeScripts, queueScripts, state, tidy } from '../state.js'

const FILTERS = [
  { id: 'all', name: 'All', fits: () => true },
  { id: 'none', name: 'Not made', fits: ({ recorded }) => !recorded },
  { id: 'older', name: 'Older text', fits: ({ recorded, made }) => recorded && !made },
]

export default {
  components: { DocumentList, ScriptRow },
  data: () => ({
    state, search: '', filter: 'all', ticked: [], expanded: '',
    toDelete: [], // scripts the user is asked about
    otherVoices: {}, // another voice per name in the scripts. Counts only for Generate and Add to queue, and only while this document is open
  }),
  computed: {
    document() { return state.documents.find(({ document }) => document === state.open) },
    scripts() { return this.document?.scripts ?? [] },
    filters() { return FILTERS.map((filter) => ({ ...filter, count: this.scripts.filter(filter.fits).length })) },
    shown() {
      const wanted = this.search.trim().toLowerCase()
      const { fits } = FILTERS.find(({ id }) => id === this.filter)
      return this.scripts.filter((script) => fits(script) && script.title.toLowerCase().includes(wanted))
    },
    groups() { return groupByCardFolder(this.shown) },
    chosen() { return this.scripts.filter(({ name }) => this.ticked.includes(name)) },
    // What Generate and Add to queue send. A text that is cut off can only be deleted.
    toMake() { return this.chosen.filter(({ cutOff }) => !cutOff).map((script) => ({ ...script, voice: this.otherVoices[script.asked] ?? script.voice })) },
    // One menu for each voice the ticked scripts ask for.
    voices() { return [...new Map(this.toMake.map(({ asked, voice }) => [asked, voice]))].map(([asked, voice]) => ({ asked, voice })) },
    hint() {
      const without = this.voices.filter(({ voice }) => !voice).map(({ asked }) => asked)
      if (without.length) return `Choose a voice for ${without.join(', ')}`
      const again = this.toMake.filter(({ tracks, voice }) => tracks.some((track) => track.voice === voice && track.change !== 'words')).length
      return again ? `${again} already made, new takes will replace ${again > 1 ? 'them' : 'it'}` : ''
    },
    withoutVoice() { return this.toMake.some(({ voice }) => !voice) },
  },
  watch: {
    ticked() { this.toDelete = [] },
    'state.open'() { this.ticked = []; this.search = ''; this.filter = 'all'; this.expanded = ''; this.toDelete = []; this.otherVoices = {}; this.$refs.list?.scrollTo(0, 0) },
  },
  methods: {
    makeScripts, queueScripts, tidy,
    allTicked(scripts) { const usable = scripts.filter(({ cutOff }) => !cutOff); return usable.length > 0 && usable.every(({ name }) => this.ticked.includes(name)) },
    async deleteAsked() {
      const names = this.toDelete.map(({ name }) => name)
      if (await deleteScripts(this.toDelete)) this.ticked = this.ticked.filter((name) => !names.includes(name))
      this.toDelete = []
    },
    // Ticks all of these, or none when they all were. Ticks on scripts that are not shown stay.
    tickAll(scripts, wanted) {
      const names = scripts.filter(({ cutOff }) => !cutOff).map(({ name }) => name)
      this.ticked = wanted ? [...new Set([...this.ticked, ...names])] : this.ticked.filter((name) => !names.includes(name))
    },
  },
  template: /* html */ `
  <div class="view view--with-rail">
    <document-list />
    <div v-if="document" class="work">
      <header class="work__head">
        <div>
          <h2 class="work__name">{{ document.document }}</h2>
          <p class="soft">{{ document.recorded }} of {{ scripts.length }} recorded</p>
        </div>
      </header>
      <details v-if="document.problems.length || document.fixable" class="notice">
        <summary>{{ document.problems.length ? document.problems.length + (document.problems.length > 1 ? ' format problems' : ' format problem') : 'Formatting can be cleaned up' }}</summary>
        <ul><li v-for="problem in document.problems" :key="problem">{{ problem }}</li></ul>
        <p v-if="document.fixable"><button type="button" class="key key--small" :disabled="state.running" @click="tidy(document.document)">Clean up formatting</button> No word changes. The original is kept.</p>
      </details>

      <section class="panel scripts" aria-label="Scripts">
        <header class="panel__head">
          <label class="check"><input type="checkbox" :checked="allTicked(shown)" :disabled="!shown.length" @change="tickAll(shown, $event.target.checked)"> Select all shown</label>
          <div class="segments" role="group" aria-label="Show">
            <button v-for="{ id, name, count } in filters" :key="id" type="button" :aria-pressed="filter === id" @click="filter = id">{{ name }} <span class="count">{{ count }}</span></button>
          </div>
          <input v-model="search" class="scripts__search" type="search" placeholder="Find a title" aria-label="Find a title">
        </header>
        <div ref="list" class="scripts__list">
          <section v-for="{ key, kind, name, groups: named, members } in groups" :key="key" class="folder" :class="{ 'folder--egg': kind === 'easter-egg', 'folder--none': !kind }">
            <h3 class="group">
              <label class="check"><input type="checkbox" :checked="allTicked(members)" :aria-label="'Select all in ' + name" @change="tickAll(members, $event.target.checked)"> {{ name }}</label>
              <span class="group__named">{{ named.filter((group) => group !== name).join(', ') }}</span>
              <span class="count">{{ members.length }}</span>
            </h3>
            <ul>
              <script-row v-for="script in members" :key="script.name" :script="script" :expanded="expanded === script.name" @toggle="expanded = expanded === script.name ? '' : script.name">
                <template #start><input v-model="ticked" type="checkbox" :value="script.name" :aria-label="'Select ' + script.title"></template>
                <template #actions><button type="button" class="link link--quiet" :disabled="Boolean(state.busyWith)" :aria-label="'Delete ' + script.title" @click="toDelete = [script]">Delete</button></template>
              </script-row>
            </ul>
          </section>
          <p v-if="!shown.length" class="empty">{{ search ? 'No title has this in it.' : 'Nothing here. Every script of this document is under All.' }}</p>
        </div>
        <footer v-if="toDelete.length" class="actions">
          <button type="button" class="key key--hot" @click="deleteAsked">Yes, delete {{ toDelete.length }}</button>
          <button type="button" class="key" @click="toDelete = []">Cancel</button>
          <span>Deletes the text and every recording of {{ toDelete.length > 1 ? 'these scripts' : '"' + toDelete[0].title + '"' }}, also the remade copy. The audio cannot be brought back.</span>
        </footer>
        <footer v-else-if="chosen.length" class="actions">
          <button type="button" class="key key--hot" :disabled="!state.canMake || withoutVoice || !toMake.length" @click="makeScripts(toMake)">{{ state.running ? 'Add ' + toMake.length + ' to this run' : 'Generate ' + toMake.length }}</button>
          <button type="button" class="key" :disabled="Boolean(state.busyWith) || withoutVoice || !toMake.length" @click="queueScripts(toMake)">Add {{ toMake.length }} to queue</button>
          <label v-for="{ asked, voice } in voices" :key="asked" class="field field--inline">{{ asked && voices.length > 1 ? 'Voice for ' + asked : 'Voice' }}
            <voice-select :model-value="voice" @update:model-value="otherVoices = { ...otherVoices, [asked]: $event }" />
          </label>
          <best-of-three />
          <span class="soft">{{ hint }}</span>
          <button type="button" class="link actions__end" :disabled="Boolean(state.busyWith)" @click="toDelete = chosen">Delete {{ chosen.length }}</button>
          <button type="button" class="link" @click="ticked = []">Clear selection</button>
        </footer>
      </section>
    </div>
  </div>`,
}
