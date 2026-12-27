import { state } from '../state.js'

// The one place where the page says what went wrong.
export default {
  data: () => ({ state }),
  computed: {
    runFailed() { return state.job.state === 'failed' ? state.job.error : '' },
    problems() { return [...new Set([state.offline, state.error, this.runFailed])].filter(Boolean) },
  },
  template: /* html */ `
  <div class="notices">
    <p v-for="problem in problems" :key="problem" class="notice notice--bad" role="alert">{{ problem }}
      <button v-if="problem === state.error" type="button" class="link" @click="state.error = ''">Dismiss</button>
    </p>
    <p v-if="state.running && state.job.warning" class="notice" role="status">{{ state.job.warning }}</p>
  </div>`,
}
