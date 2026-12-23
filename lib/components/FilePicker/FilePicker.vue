<!--
  - SPDX-FileCopyrightText: 2023-2024 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcDialog
		v-model:open="isOpen"
		:buttons="dialogButtons"
		:name="name"
		size="large"
		contentClasses="file-picker__content"
		dialogClasses="file-picker"
		navigationClasses="file-picker__navigation"
		@update:open="handleClose">
		<template #navigation="{ isCollapsed }">
			<FilePickerNavigation
				v-model:currentView="currentView"
				v-model:filterString="filterString"
				:isCollapsed
				:disabledNavigation />
		</template>

		<div class="file-picker__main">
			<!-- Header title / file list breadcrumbs -->
			<FilePickerBreadcrumbs
				v-if="currentView === 'files'"
				v-model:path="currentPath"
				:showMenu="showCreateMenu"
				@createNode="onCreateFolder" />
			<div v-else class="file-picker__view">
				<h3>{{ viewHeadline }}</h3>
			</div>

			<!-- File list -->
			<!-- If loading or files found show file list, otherwise show empty content-->
			<FileList
				v-if="isLoading || filteredFiles.length > 0"
				v-model:path="currentPath"
				v-model:selectedFiles="selectedFiles"
				:allowPickDirectory="allowPickDirectory"
				:currentView="currentView"
				:files="filteredFiles"
				:multiselect="multiselect"
				:loading="isLoading"
				:name="viewHeadline"
				:canPick="canPickFn"
				@update:path="currentView = 'files'" />
			<NcEmptyContent
				v-else-if="filterString"
				:name="t('No matching files')"
				:description="t('No files matching your filter were found.')">
				<template #icon>
					<IconFile />
				</template>
			</NcEmptyContent>
			<NcEmptyContent
				v-else
				:name="t('No files in here')"
				:description="noFilesDescription">
				<template #icon>
					<IconFile />
				</template>
			</NcEmptyContent>
		</div>
	</NcDialog>
</template>

<script setup lang="ts">
import type { INode } from '@nextcloud/files'
import type { IFilesViewId } from '../../composables/views.ts'
import type { IDialogButton, IFilePickerButton, IFilePickerButtonFactory, IFilePickerCanPick, IFilePickerFilter } from '../types.ts'

import { emit as emitOnEventBus } from '@nextcloud/event-bus'
import { Permission } from '@nextcloud/files'
import { computed, onMounted, ref, shallowRef, toRef, watch } from 'vue'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import IconFile from 'vue-material-design-icons/File.vue'
import FileList from './FileList.vue'
import FilePickerBreadcrumbs from './FilePickerBreadcrumbs.vue'
import FilePickerNavigation from './FilePickerNavigation.vue'
import { useDAVFiles } from '../../composables/dav.ts'
import { useFilesSettings } from '../../composables/filesSettings.ts'
import { useMimeFilter } from '../../composables/mime.ts'
import { showError } from '../../toast.ts'
import { t } from '../../utils/l10n.ts'
import { logger } from '../../utils/logger.ts'

const props = withDefaults(defineProps<{
	/** Buttons to be displayed */
	buttons: IFilePickerButton[] | IFilePickerButtonFactory

	/** The name of file picker dialog (heading) */
	name: string

	/**
	 * Can directories be picked
	 *
	 * @default false
	 */
	allowPickDirectory?: boolean

	/**
	 * Can new Files/folders be created
	 *
	 * @default false
	 */
	noMenu?: boolean

	/**
	 * Is the navigation disabled
	 */
	disabledNavigation?: boolean

	/**
	 * Custom filter function used to filter pickable files
	 */
	filterFn?: IFilePickerFilter

	/**
	 * Custom function to decide if a node can be picked
	 */
	canPickFn?: IFilePickerCanPick

	/**
	 * List of allowed mime types
	 * You can use placeholders for e.g. allowing all subtypes of images `['image/*']`.
	 * Note that if unset all files are allowed, which is the same as passing `['*∕*']`
	 *
	 * @default []
	 */
	mimetypeFilter?: string[]

	/**
	 * Is it allowed to pick multiple files
	 */
	multiselect?: boolean

	/**
	 * The initial path of the file picker
	 *
	 * @default '/'
	 */
	path?: string
}>(), {
	allowPickDirectory: false,
	noMenu: false,
	disabledNavigation: false,
	filterFn: undefined,
	canPickFn: undefined,
	mimetypeFilter: () => [],
	multiselect: false,
	path: undefined,
})

const emit = defineEmits<{
	(e: 'close', v?: INode[]): void
}>()

const isOpen = ref(true)

/**
 * Name of the currently active view
 */
const currentView = ref<IFilesViewId>('files')

/**
 * Last path navigated to using the file picker
 * (required as sessionStorage is not reactive)
 */
const savedPath = ref(window?.sessionStorage.getItem('NC.FilePicker.LastPath') || '/')

/**
 * The path the user manually navigated to using this filepicker instance
 */
const navigatedPath = ref('')

/**
 * The current path that should be picked from
 */
const currentPath = computed({
	get: () => {
		// Only use the path for the files view as favorites and recent only works on the root
		return currentView.value === 'files' ? navigatedPath.value || props.path || savedPath.value : '/'
	},
	set: (path: string) => {
		// forward setting the current path to the navigated path
		navigatedPath.value = path
	},
})

/**
 * All currently selected files
 */
const selectedFiles = shallowRef<INode[]>([])

/**
 * A string used to filter files in current view
 */
const filterString = ref('')

const {
	files,
	folder: currentFolder,
	isLoading,
	loadFiles,
	createDirectory,
} = useDAVFiles(currentView, currentPath)

/**
 * Whether the "New" menu should be offered:
 * not if disabled by the caller, and not if the current folder is known to not allow creating nodes
 * (missing create permission or no quota left).
 */
const showCreateMenu = computed(() => {
	if (props.noMenu) {
		return false
	}
	const folder = currentFolder.value
	if (!folder) {
		return false
	}
	// `0` means no quota left, negative values mean unknown or unlimited
	const quota = Number(folder.attributes?.['quota-available-bytes'])
	return (folder.permissions & Permission.CREATE) !== 0 && quota !== 0
})

// Save the navigated path to the session storage on change
watch([navigatedPath], () => {
	if (props.path === undefined && navigatedPath.value) {
		window.sessionStorage.setItem('NC.FilePicker.LastPath', navigatedPath.value)
	}
	// Reset selected files
	selectedFiles.value = []
	// Reset filter string
	filterString.value = ''
})

/**
 * Flag that is set when a button was clicked to prevent the default close event to be emitted
 * This is needed as `handleButtonClick` is async and thus might execute after NcDialog already closed
 */
let isHandlingCallback = false

/**
 * Map buttons to Dialog buttons by wrapping the callback function to pass the selected files
 */
const dialogButtons = computed(() => {
	const nodes = selectedFiles.value.length === 0
		&& props.allowPickDirectory
		&& currentFolder.value
		// either no canPickFn is provided or the current folder is pickable
		&& (!props.canPickFn || props.canPickFn(currentFolder.value))
		? [currentFolder.value]
		: selectedFiles.value

	const buttons = typeof props.buttons === 'function'
		? props.buttons(nodes, currentPath.value, currentView.value)
		: props.buttons

	return buttons.map((button) => ({
		...button,
		disabled: button.disabled || isLoading.value
			|| (props.allowPickDirectory && currentView.value === 'files'
				&& (!currentFolder.value || currentFolder.value.path !== currentPath.value)),
		callback: () => {
			// lock default close handling
			isHandlingCallback = true
			return handleButtonClick(button.callback, nodes)
		},
	} satisfies IDialogButton))
})

/**
 * @param callback - Callback of the button
 * @param nodes - Currently selected nodes
 */
async function handleButtonClick(callback: IFilePickerButton['callback'], nodes: INode[]) {
	const ret = await callback(nodes)
	if (ret !== false) {
		emit('close', nodes)
	}
	// Unlock close
	isHandlingCallback = false
	return ret
}

/**
 * Headline to be used on the current view
 */
const viewHeadline = computed(() => currentView.value === 'favorites' ? t('Favorites') : (currentView.value === 'recent' ? t('Recent') : ''))

const { isSupportedMimeType } = useMimeFilter(toRef(props, 'mimetypeFilter')) // vue 3.3 will allow cleaner syntax of toRef(() => props.mimetypeFilter)

onMounted(() => loadFiles())

const { showHiddenFiles } = useFilesSettings()

/**
 * The files list filtered by the current value of the filter input
 */
const filteredFiles = computed(() => {
	let filtered = files.value

	if (!showHiddenFiles.value) {
		// Hide hidden files if not configured otherwise
		filtered = filtered.filter((file) => !file.basename.startsWith('.'))
	}
	if (props.mimetypeFilter.length > 0) {
		// filter by mime type but always include folders to navigate
		filtered = filtered.filter((file) => file.type === 'folder' || (file.mime && isSupportedMimeType(file.mime)))
	}
	if (filterString.value) {
		filtered = filtered.filter((file) => file.basename.toLowerCase().includes(filterString.value.toLowerCase()))
	}
	if (props.filterFn) {
		filtered = filtered.filter((f) => props.filterFn!(f as INode))
	}
	return filtered
})

/**
 * If no files are found in the current view this message will be shown in the EmptyContent
 */
const noFilesDescription = computed(() => {
	if (currentView.value === 'files') {
		return t('Upload some content or sync with your devices!')
	} else if (currentView.value === 'recent') {
		return t('Files and folders you recently modified will show up here.')
	} else {
		return t('Files and folders you mark as favorite will show up here.')
	}
})

/**
 * Handle creating new folder (breadcrumb menu)
 * This will create the folder using WebDAV, reload the directory content and signal the directory creation to fhe files app
 *
 * @param name The new folder name
 */
async function onCreateFolder(name: string) {
	try {
		const folder = await createDirectory(name)
		navigatedPath.value = folder.path
		// emit event bus to force files app to reload that file if needed
		emitOnEventBus('files:node:created', files.value.filter((file) => file.basename === name)[0])
	} catch (error) {
		logger.warn('Could not create new folder', { name, error })
		// show error to user
		showError(t('Could not create the new folder'))
	}
}

/**
 * Handle closing the file picker
 *
 * @param open If the dialog is open
 */
function handleClose(open: boolean) {
	if (!open && !isHandlingCallback) {
		emit('close')
	}
}
</script>

<style scoped lang="scss">
.file-picker {
	&__view {
		height: 50px; // align with breadcrumbs
		display: flex;
		justify-content: start;
		align-items: center;

		h3 {
			font-weight: bold;
			height: fit-content;
			margin: 0;
		}
	}

	&__main {
		box-sizing: border-box;
		width: 100%;
		display: flex;
		flex-direction: column;
		// Auto fit height
		min-height: 0;
		flex: 1;
		// align with navigation on smaller screens
		padding-inline: 2px;

		* {
			box-sizing: border-box;
		}
	}
}

:deep(.file-picker) {
	// Dialog is max. 900px wide so the best looking height seems to be 800px
	height: min(80vh, 800px)!important;
}

@media (max-width: 512px) {
	:deep(.file-picker) {
		// below 512px the modal is fullscreen so we use 100% height - margin of heading (4px + 12px) - height of heading (default-clickable-area)
		height: calc(100% - 16px - var(--default-clickable-area))!important;
	}
}

:deep(.file-picker__content) {
	display: flex;
	flex-direction: column;
	overflow: hidden;
}
</style>
