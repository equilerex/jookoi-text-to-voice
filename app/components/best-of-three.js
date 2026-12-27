import { state } from '../state.js'

export default {
  data: () => ({ state }),
  template: /* html */ `
  <label class="check" title="Three takes per script, the liveliest good one wins. Takes three times as long"><input v-model="state.bestOfThree" type="checkbox"> Best of three takes</label>`,
}
