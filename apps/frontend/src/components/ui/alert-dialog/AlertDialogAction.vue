<script setup lang="ts">
import type { AlertDialogActionProps } from "reka-ui"
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { AlertDialogAction, useForwardProps } from "reka-ui"
import { buttonVariants, type ButtonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const props = defineProps<
  AlertDialogActionProps & {
    variant?: ButtonVariants["variant"]
    size?: ButtonVariants["size"]
    class?: HTMLAttributes["class"]
  }
>()

const delegatedProps = reactiveOmit(props, "class", "variant", "size")

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <AlertDialogAction
    v-bind="forwardedProps"
    :class="cn(buttonVariants({ variant: props.variant, size: props.size }), props.class)"
  >
    <slot />
  </AlertDialogAction>
</template>
