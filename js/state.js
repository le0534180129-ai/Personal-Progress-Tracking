// Ephemeral UI state (not saved, not synced).
import { store } from './store.js';
import { today } from './util.js';

export const ui = {
  tab: 'home',
  date: today(),            // date edited on the update screen
  fillDate: '',             // day being completed on the "השלמה" screen
  period: 'month',          // data screen
  goalsView: 'goals',       // 'goals' | 'nefesh'
  editHabits: false,
  editGoals: false,
  editMiddot: false,
  editGroups: {},           // groupId -> true
  pickMiddah: false,
  addingGroup: false,
  settingsOpen: false,
  settingsDomain: 'health',
  editTracker: null,
  addingArea: false,
  draft: {},                // sheet form drafts
};

export function setUi(patch) {
  Object.assign(ui, patch);
  store.emit('ui');
}
