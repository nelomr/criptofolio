<script setup lang="ts">
/**
 * WorkspaceHeader — Contextual view header rendered at the top of the inset workspace sheet.
 *
 * Keeps navigation strictly in AppSidebar while giving each view a clean mono eyebrow kicker,
 * bold title, optional subtitle, and right-aligned contextual action slot.
 */

defineProps<{
  kicker: string;
  title: string;
  subtitle?: string;
}>();
</script>

<template>
  <header
    class="flex flex-col gap-3 border-b border-border-soft bg-surface px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5 lg:px-7"
  >
    <div class="min-w-0">
      <span
        class="mb-1 block font-mono text-[10.5px] font-semibold uppercase tracking-[0.18em] text-muted"
      >
        {{ kicker }}
      </span>
      <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <h1 class="text-xl font-bold tracking-tight text-fg sm:text-[22px] leading-tight">
          {{ title }}
        </h1>
        <p v-if="subtitle" class="text-[13px] text-muted">
          {{ subtitle }}
        </p>
      </div>
    </div>

    <div
      v-if="$slots.actions"
      class="flex shrink-0 flex-wrap items-center justify-start gap-2 sm:justify-end"
    >
      <slot name="actions" />
    </div>
  </header>
</template>
