// One text on its own: written here, or copied from a script in a document. It is saved in narrations/Single runs.md.
import ScriptRow from '../components/script-row.js'
import { SINGLE_RUNS } from '../config.js'
import { copyToDraft, makeDraft, restoreDraft, state } from '../state.js'

export default {
  components: { ScriptRow },
  data: () => ({ state, saved: '', sending: false, expanded: '' }),
  computed: {
    groups() { return [...new Set(state.loaded.flatMap(({ scripts }) => scripts.map(({ group }) => group)))].filter(Boolean).sort() },
    runs() { return [...state.documents.find(({ document }) => document === SINGLE_RUNS)?.scripts ?? []].reverse() },
    ready() { return Boolean(state.draft.name.trim() && state.draft.voice && state.draft.text.trim()) && !this.sending },
  },
  methods: {
    copyToDraft, restoreDraft,
    set(field, value) { state.draft = { ...state.draft, [field]: value } },
    async send(later) {
      const name = state.draft.name.trim()
      this.saved = ''
      this.sending = true
      if (await makeDraft(later)) this.saved = `"${name}" is ${later ? 'in the queue' : 'being made'}. Change the name to make another one.`
      this.sending = false
    },
  },
  template: /* html */ `
  <div class="view view--columns">
    <panel-box class="column" title="Text">
      <template v-if="state.draft.from" #head><span class="soft">Copied from {{ state.draft.from }}</span></template>
      <form class="form" @submit.prevent="send(false)">
        <p v-if="state.replaced" class="notice">The text you had here was replaced. <button type="button" class="link" @click="restoreDraft">Bring it back</button></p>
        <div class="form__pair">
          <label class="field">File name <input :value="state.draft.name" maxlength="100" placeholder="The Kettle v2" @input="set('name', $event.target.value)"></label>
          <label class="field">Voice <voice-select :model-value="state.draft.voice" @update:model-value="set('voice', $event)" /></label>
        </div>
        <label class="field">Group <span class="soft">The folder it is saved in, and its button on the SD card</span>
          <input :value="state.draft.group" list="groups" placeholder="other" @input="set('group', $event.target.value)">
          <datalist id="groups"><option v-for="group in groups" :key="group" :value="group"></option></datalist>
        </label>
        <label class="field">Direction <span class="soft">What happens, and how the narrator feels about it</span>
          <textarea :value="state.draft.direction" rows="2" @input="set('direction', $event.target.value)"></textarea>
        </label>
        <label class="field">Text <span class="soft">{{ state.draft.text.trim().length }} characters</span>
          <textarea :value="state.draft.text" rows="14" @input="set('text', $event.target.value)"></textarea>
        </label>
        <p v-if="saved" role="status">{{ saved }}</p>
        <div class="actions">
          <button type="submit" class="key key--hot" :disabled="!ready || !state.canMake">{{ state.running ? 'Add to this run' : 'Generate' }}</button>
          <button type="button" class="key" :disabled="!ready || Boolean(state.busyWith)" @click="send(true)">Add to queue</button>
          <best-of-three />
        </div>
      </form>
    </panel-box>
    <panel-box class="column" title="Single runs" :count="runs.length">
      <p v-if="!runs.length" class="empty">Texts you make here are listed on this side.</p>
      <ul>
        <script-row v-for="run in runs" :key="run.name" :script="run" :expanded="expanded === run.name" @toggle="expanded = expanded === run.name ? '' : run.name">
          <template #actions><button type="button" class="link" :aria-label="'Copy ' + run.title + ' to a new variation'" @click="copyToDraft(run)">Copy</button></template>
        </script-row>
      </ul>
    </panel-box>
  </div>`,
}
