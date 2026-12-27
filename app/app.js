import { createApp } from 'vue'
import AppHeader from './components/app-header.js'
import AppNotices from './components/app-notices.js'
import BestOfThree from './components/best-of-three.js'
import PanelBox from './components/panel-box.js'
import PlayButton from './components/play-button.js'
import PlayerDeck from './components/player-deck.js'
import StatusLight from './components/status-light.js'
import VoiceSelect from './components/voice-select.js'
import { start, state } from './state.js'
import QueueView from './views/queue-view.js'
import ReviewView from './views/review-view.js'
import ScriptsView from './views/scripts-view.js'
import SingleView from './views/single-view.js'
import VariantsView from './views/variants-view.js'

// A new view needs a line here. Its id is the address after #, count is the number on its button.
const views = [
  { id: 'scripts', name: 'Scripts', component: ScriptsView },
  { id: 'queue', name: 'Queue', component: QueueView, count: () => state.queue.length },
  { id: 'review', name: 'Review', component: ReviewView, count: () => state.review.length },
  { id: 'variants', name: 'Variants', component: VariantsView, count: () => state.variants.filter(({ keptBoth }) => !keptBoth).length },
  { id: 'single', name: 'Single run', component: SingleView },
]
const viewInAddress = () => views.find(({ id }) => id === location.hash.slice(1))?.id ?? views[0].id

// Every view stays on the page, so ticks, filters and typed text are still there after a switch.
const app = createApp({
  components: { AppHeader, AppNotices, PlayerDeck },
  data: () => ({ view: viewInAddress() }),
  created() {
    this.views = views
    window.addEventListener('hashchange', () => { this.view = viewInAddress() })
    start()
  },
  template: /* html */ `
  <app-header :views="views" :view="view" />
  <app-notices />
  <main><component :is="component" v-for="{ id, component } in views" v-show="view === id" :key="id" /></main>
  <player-deck />`,
})
// Used in more than one view, so every template knows them.
Object.entries({ StatusLight, PanelBox, PlayButton, VoiceSelect, BestOfThree }).forEach(([name, component]) => app.component(name, component))
app.mount('#app')
