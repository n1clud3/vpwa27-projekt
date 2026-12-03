import { defineStore } from 'pinia';
import { ref } from 'vue';

/**
 * Layout state that more than one place needs to change.
 * membersPanelOpen: the right drawer with channel members (chat.vue),
 * toggled by its button and opened by the /list command (boot/commands.ts).
 */
export const useUiStore = defineStore('ui', () => {
  const membersPanelOpen = ref(false);
  return { membersPanelOpen };
});
