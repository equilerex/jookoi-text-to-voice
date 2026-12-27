// Tracks the checks doubt. The user listens and decides.
import { keepTracks, state, throwAwayTracks } from '../state.js'

export default {
  data: () => ({ state, ticked: [] }),
  computed: {
    groups() { return [...Map.groupBy(state.review, ({ voice, problem }) => `${voice}: ${problem.split(/[.:]/)[0]}`)] },
    chosen() { return state.review.filter(({ id }) => this.ticked.includes(id)) },
    locked() { return !this.chosen.length || Boolean(state.busyWith) },
  },
  methods: {
    allTicked(entries) { return entries.every(({ id }) => this.ticked.includes(id)) },
    tickAll(entries, wanted) {
      const ids = entries.map(({ id }) => id)
      this.ticked = wanted ? [...new Set([...this.ticked, ...ids])] : this.ticked.filter((id) => !ids.includes(id))
    },
    async keep() { if (await keepTracks(this.chosen)) this.ticked = [] },
    async throwAway(again) { if (await throwAwayTracks(this.chosen, again)) this.ticked = [] },
  },
  template: /* html */ `
  <div class="view view--single">
    <panel-box title="To review" :count="state.review.length">
      <p v-if="!state.review.length" class="empty">Nothing to review. Tracks the checks doubt wait here for you.</p>
      <template v-else>
        <p class="soft">The checks doubt these tracks. The ones you keep go to the SD card.</p>
        <div class="actions actions--top">
          <label class="check"><input type="checkbox" :checked="allTicked(state.review)" @change="tickAll(state.review, $event.target.checked)"> Select all</label>
          <button type="button" class="key key--hot" :disabled="!chosen.length" @click="keep">Keep {{ chosen.length || '' }}</button>
          <button type="button" class="key" :disabled="locked" @click="throwAway(true)">Throw away and queue again</button>
          <button type="button" class="key" :disabled="locked" @click="throwAway(false)">Throw away</button>
        </div>
        <section v-for="[reason, entries] in groups" :key="reason">
          <h3 class="group"><label class="check"><input type="checkbox" :checked="allTicked(entries)" :aria-label="'Select all, ' + reason" @change="tickAll(entries, $event.target.checked)"> {{ reason }}</label><span class="count">{{ entries.length }}</span></h3>
          <ul class="rows">
            <li v-for="entry in entries" :key="entry.id" class="row">
              <label class="check row__name"><input v-model="ticked" type="checkbox" :value="entry.id">
                <span>{{ entry.title }} <span class="soft">{{ entry.document }}</span><span class="row__problem">{{ entry.problem }}</span></span></label>
              <play-button :track="entry.track" :title="entry.title" :voice="entry.voice">Play</play-button>
            </li>
          </ul>
        </section>
      </template>
    </panel-box>
  </div>`,
}
