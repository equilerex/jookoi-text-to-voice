// The run, what is held for the next one, and what has no track in its own voice yet.
import { STATE_NAMES } from '../config.js'
import { moved, planMissing } from '../missing.js'
import { makeQueue, queueScripts, removeFromQueue, state } from '../state.js'

export default {
  data: () => ({ state }),
  computed: {
    queueGroups() { return [...Map.groupBy(state.queue, ({ document }) => document)] },
    missing() {
      return planMissing(state.documents.map(({ document, scripts }) => ({
        document, scripts: scripts.filter(({ missing }) => missing),
      })), state.plan.order, state.plan.skipped)
    },
    wanted() { return this.missing.filter(({ wanted }) => wanted).flatMap(({ scripts }) => scripts) },
  },
  methods: {
    makeQueue, queueScripts, removeFromQueue,
    stateName: (item) => !state.running && item.state === 'waiting' ? 'Not made' : STATE_NAMES[item.state],
    move(document, step) { state.plan = { ...state.plan, order: moved(this.missing.map((one) => one.document), document, step) } },
    include(document, wanted) { state.plan = { ...state.plan, skipped: [...state.plan.skipped.filter((name) => name !== document), ...(wanted ? [] : [document])] } },
  },
  template: /* html */ `
  <div class="view view--columns">
    <div class="column">
      <panel-box v-if="state.run" :title="state.running ? 'This run' : 'Last run'">
        <template #head><span class="soft">{{ state.run.summary }}</span></template>
        <div v-if="state.running" class="run">
          <progress :value="state.run.finished" :max="state.run.total" aria-label="Scripts finished"></progress>
          <span>{{ state.run.step }}</span><span class="count">{{ state.run.time }}</span>
        </div>
        <ul class="rows rows--limited">
          <li v-for="item in state.run.items" :key="item.id" class="row">
            <status-light :state="!state.running && item.state === 'waiting' ? 'none' : item.state" />
            <span class="row__name">{{ item.title }} <span class="soft">{{ item.voice }}, {{ item.document }}</span>
              <span v-if="item.error || item.problem" class="row__problem">{{ item.error || item.problem }}</span></span>
            <span class="soft">{{ stateName(item) }}</span>
            <play-button v-if="item.track" :track="item.track" :title="item.title" :voice="item.voice">Play</play-button>
          </li>
        </ul>
      </panel-box>

      <panel-box title="Queue" :count="state.queue.length">
        <template v-if="state.queue.length" #head>
          <button type="button" class="link" :disabled="Boolean(state.busyWith)" @click="removeFromQueue(state.queue)">Empty the queue</button>
          <button type="button" class="key key--small key--hot" :disabled="!state.canMake" @click="makeQueue">{{ state.running ? 'Add queue to this run' : 'Generate queue' }}</button>
        </template>
        <p v-if="!state.queue.length" class="empty">The queue is empty. Tick scripts under <a href="#scripts">Scripts</a> and add them, or add what is not made yet.</p>
        <details v-for="[document, items] in queueGroups" :key="document" class="fold">
          <summary>{{ document }} <span class="count">{{ items.length }}</span></summary>
          <ul class="rows">
            <li v-for="item in items" :key="item.id" class="row">
              <status-light :state="item.state === 'failed' ? 'failed' : 'waiting'" />
              <span class="row__name">{{ item.title }} <span class="soft">{{ item.voice }}</span>
                <span v-if="item.error" class="row__problem">{{ item.error }}</span></span>
              <button type="button" class="link" :disabled="Boolean(state.busyWith)" :aria-label="'Remove ' + item.title + ' from the queue'" @click="removeFromQueue([item])">Remove</button>
            </li>
          </ul>
          <p><button type="button" class="link" :disabled="Boolean(state.busyWith)" @click="removeFromQueue(items)">Remove all of {{ document }}</button></p>
        </details>
      </panel-box>
    </div>

    <panel-box class="column" title="Not made yet" :count="wanted.length">
      <template v-if="state.plan.order.length" #head><button type="button" class="link" @click="state.plan = { ...state.plan, order: [] }">Usual order</button></template>
      <p v-if="!missing.length" class="empty">Every script has a track.</p>
      <template v-else>
        <p class="soft">Made from top to bottom. Untick what should wait.</p>
        <ol class="rows">
          <li v-for="({ document, wanted, scripts, elsewhere, voices }, index) in missing" :key="document" class="row">
            <label class="check row__name"><input type="checkbox" :checked="wanted" @change="include(document, $event.target.checked)">
              <span>{{ document }} <span class="soft">{{ voices.join(', ') }}{{ elsewhere ? ', ' + elsewhere + ' more made in another document' : '' }}</span></span></label>
            <span class="count">{{ scripts.length }}</span>
            <span class="row__move">
              <button type="button" class="key key--tiny" :disabled="!index" :aria-label="'Move ' + document + ' up'" @click="move(document, -1)">↑</button>
              <button type="button" class="key key--tiny" :disabled="index === missing.length - 1" :aria-label="'Move ' + document + ' down'" @click="move(document, 1)">↓</button>
            </span>
          </li>
        </ol>
        <div class="actions">
          <button type="button" class="key" :disabled="!wanted.length || Boolean(state.busyWith)" @click="queueScripts(wanted)">Add {{ wanted.length }} to queue</button>
          <best-of-three />
        </div>
      </template>
    </panel-box>
  </div>`,
}
