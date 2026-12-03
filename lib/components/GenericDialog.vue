<!--
  - SPDX-FileCopyrightText: 2024 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcDialog
		dialogClasses="nc-generic-dialog"
		:buttons="dialogButtons"
		:name
		:message="text"
		@update:open="$emit('close', false)">
		<NcNoteCard v-if="severity" :type="severity">
			<p v-text="text" />
		</NcNoteCard>
		<!-- eslint-disable-next-line vue/no-v-html -->
		<div v-if="html" v-html="html" />
	</NcDialog>
</template>

<script setup lang="ts">
import type { IDialogButton, IDialogSeverity } from './types.ts'

import { computed, onMounted, onUnmounted } from 'vue'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'

const props = defineProps<{
	/**
	 * Headline of the dialog
	 */
	name: string

	/**
	 * Main text of the dialog
	 */
	text: string

	/**
	 * HTML content
	 *
	 * @deprecated DO NOT USE! This is just for backwards compatibility and will be removed in the near future!
	 */
	html?: string

	/**
	 * Buttons on the dialog
	 */
	buttons?: IDialogButton[]

	/**
	 * Severity of the dialog - if a notecard is used
	 */
	severity?: IDialogSeverity
}>()

const emit = defineEmits<{
	close: [buttonClick: boolean]
}>()

const dialogButtons = computed(() => props.buttons?.map((button) => ({
	...button,
	callback() {
		button.callback()
		emit('close', true)
	},
})))

/**
 * Warn before leaving the page while this dialog is open.
 * Backwards compatible with OC.dialogs. `unload` ignores the handler return
 * value, and Chrome blocks that event, so the listener has to be `beforeunload`.
 *
 * @param event - The beforeunload event for the open dialog
 */
function handleBeforeUnload(event: BeforeUnloadEvent) {
	event.preventDefault()
	event.returnValue = `${props.name}: ${props.text}`
}

onMounted(() => window.addEventListener('beforeunload', handleBeforeUnload))
onUnmounted(() => window.removeEventListener('beforeunload', handleBeforeUnload))
</script>

<style>
.nc-generic-dialog .dialog__actions {
	justify-content: space-between;
	min-width: calc(100% - 12px);
}
</style>
