<script setup lang="ts">
import { useEditorContext } from '../composables/useTableEditor'

const ctx = useEditorContext('ToastHost')
</script>

<template>
  <Transition name="te-toast">
    <div
      v-if="ctx.toast.value"
      :key="ctx.toast.value.id"
      class="te-toast"
      role="status"
      aria-live="polite"
    >
      <span class="te-toast__text">{{ ctx.toast.value.text }}</span>
      <button
        v-if="ctx.toast.value.actionLabel"
        type="button"
        class="te-toast__action"
        @click="ctx.runToastAction()"
      >
        {{ ctx.toast.value.actionLabel }}
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.te-toast {
  position: absolute;
  bottom: 40px;
  left: 50%;
  z-index: 40;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100% - 32px);
  padding: 8px 16px;
  border-radius: 999px;
  background: rgb(31 35 41 / 92%);
  color: #fff;
  font-size: 13px;
  white-space: nowrap;
  transform: translateX(-50%);
  pointer-events: auto;
}

.te-toast__action {
  padding: 0;
  border: 0;
  background: none;
  color: #8fb4ff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.te-toast__action:hover {
  text-decoration: underline;
}

.te-toast-enter-active,
.te-toast-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.te-toast-enter-from,
.te-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
