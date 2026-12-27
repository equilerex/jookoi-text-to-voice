import { state } from '../state.js'

export default {
  props: ['modelValue'],
  emits: ['update:modelValue'],
  data: () => ({ state }),
  template: /* html */ `
  <select @change="$emit('update:modelValue', $event.target.value)">
    <option value="" disabled :selected="!modelValue">Choose a voice</option>
    <option v-for="voice in state.voices" :key="voice" :value="voice" :selected="voice === modelValue">{{ voice }}</option>
  </select>`,
}
