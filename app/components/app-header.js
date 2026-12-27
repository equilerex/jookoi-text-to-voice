import { state, stopRun } from '../state.js'
import SpeedSlider from './speed-slider.js'

export default {
  components: { SpeedSlider },
  props: ['views', 'view'],
  data: () => ({ state }),
  methods: { stopRun },
  template: /* html */ `
  <header class="hud">
    <h1 class="hud__name">Voice workshop</h1>
    <speed-slider />
    <nav class="hud__nav" aria-label="Views">
      <a v-for="{ id, name, count } in views" :key="id" class="key key--small" :href="'#' + id" :aria-current="view === id ? 'page' : undefined">
        <status-light :state="view === id ? 'making-steady' : 'none'" />{{ name }}<span v-if="count?.()" class="hud__count">{{ count() }}</span>
      </a>
    </nav>
    <div v-if="state.busyWith" class="hud__run" role="status"><status-light state="older" />Another window is making {{ state.busyWith }}</div>
    <div v-else-if="state.running || state.run" class="hud__run">
      <a class="hud__summary" href="#queue">
        <status-light :state="state.running ? 'making' : 'done'" />
        <span role="status">{{ state.running ? '' : 'Last run: ' }}{{ state.run?.summary ?? state.job.label }}</span>
        <progress v-if="state.running && state.run" :value="state.run.finished" :max="state.run.total" aria-label="Scripts finished"></progress>
      </a>
      <button v-if="state.running && state.job.items" type="button" class="key key--small" :disabled="state.job.stopping" @click="stopRun">{{ state.job.stopping ? 'Stopping' : 'Stop now' }}</button>
    </div>
  </header>`,
}
