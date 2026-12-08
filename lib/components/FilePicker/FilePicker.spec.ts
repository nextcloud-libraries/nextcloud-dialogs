/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { INode } from '@nextcloud/files'

import { Folder, Permission } from '@nextcloud/files'
import { shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, shallowRef } from 'vue'
import FilePicker from './FilePicker.vue'

const axios = vi.hoisted(() => ({
	get: vi.fn(() => new Promise(() => {})),
}))
vi.mock('@nextcloud/axios', () => ({ default: axios }))

// Shared state injected into the mocked `useDAVFiles` composable so we can
// control the current folder without hitting WebDAV.
const dav = vi.hoisted(() => ({
	files: undefined as never,
	folder: undefined as never,
	isLoading: undefined as never,
}))
vi.mock('../../composables/dav.ts', () => ({
	useDAVFiles: () => ({
		files: dav.files,
		folder: dav.folder,
		isLoading: dav.isLoading,
		loadFiles: vi.fn(),
		createDirectory: vi.fn(),
	}),
}))

const currentFolder = new Folder({
	owner: null,
	source: 'http://example.com/dav/folder',
	root: '/',
})

describe('FilePicker', () => {
	beforeEach(() => {
		dav.files = shallowRef([]) as never
		dav.folder = shallowRef(currentFolder) as never
		dav.isLoading = ref(false) as never
	})

	afterEach(() => {
		vi.clearAllMocks()
	})

	/**
	 * Mount the FilePicker with a `buttons` factory that captures the nodes
	 * that would be passed to the button callback.
	 *
	 * @param props Additional props for the FilePicker
	 */
	function mountWithButtonSpy(props: Record<string, unknown> = {}) {
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const buttons = vi.fn((_nodes: INode[]) => [{
			label: 'Pick',
			callback: () => {},
		}])

		shallowMount(FilePicker, {
			props: {
				name: 'Test picker',
				buttons,
				...props,
			},
		})

		// The last call reflects the current selection state
		return buttons.mock.calls.at(-1)![0]
	}

	it('picks the current folder if directory picking is allowed and nothing is selected', () => {
		const nodes = mountWithButtonSpy({ allowPickDirectory: true })
		expect(nodes).toEqual([currentFolder])
	})

	it('picks the current folder if `canPickFn` allows it', () => {
		const canPickFn = vi.fn(() => true)
		const nodes = mountWithButtonSpy({ allowPickDirectory: true, canPickFn })

		expect(canPickFn).toHaveBeenCalledWith(currentFolder)
		expect(nodes).toEqual([currentFolder])
	})

	it('does not pick the current folder if `canPickFn` rejects it', () => {
		const canPickFn = vi.fn(() => false)
		const nodes = mountWithButtonSpy({ allowPickDirectory: true, canPickFn })

		expect(canPickFn).toHaveBeenCalledWith(currentFolder)
		// The unpickable folder must not be passed as a selected node
		expect(nodes).toEqual([])
	})

	it('disables confirmation when the loaded folder does not match the displayed path', () => {
		const wrapper = shallowMount(FilePicker, {
			props: {
				name: 'Test picker',
				path: '/Destination',
				allowPickDirectory: true,
				buttons: [{ label: 'Pick', callback: () => {} }],
			},
		})

		const buttons = wrapper.getComponent({ name: 'NcDialog' }).props('buttons') as Array<{ disabled: boolean }>
		expect(buttons[0]!.disabled).toBe(true)
	})

	describe('"New" menu', () => {
		const global = { stubs: { NcDialog: { template: '<div><slot /></div>' } } }

		function showsMenu(permissions: number, quota?: number) {
			dav.folder = shallowRef(new Folder({
				owner: 'admin',
				source: 'http://example.com/remote.php/dav/files/admin/folder',
				root: '/files/admin',
				permissions,
				attributes: quota === undefined ? {} : { 'quota-available-bytes': quota },
			})) as never
			const wrapper = shallowMount(FilePicker, {
				props: { name: 'Test picker', buttons: [] },
				global,
			})
			return wrapper.findComponent({ name: 'FilePickerBreadcrumbs' }).props('showMenu')
		}

		it('is shown if the folder allows creating nodes', () => {
			expect(showsMenu(Permission.ALL, 1024)).toBe(true)
			expect(showsMenu(Permission.ALL, -3)).toBe(true)
			expect(showsMenu(Permission.ALL)).toBe(true)
		})

		it('is hidden without create permission', () => {
			expect(showsMenu(Permission.READ)).toBe(false)
		})

		it('is hidden if there is no quota left', () => {
			expect(showsMenu(Permission.ALL, 0)).toBe(false)
		})

		it('is hidden with `noMenu`', () => {
			dav.folder = shallowRef(new Folder({ owner: 'admin', source: 'http://example.com/remote.php/dav/files/admin/folder', root: '/files/admin', permissions: Permission.ALL })) as never
			const wrapper = shallowMount(FilePicker, { props: { name: 'Test picker', buttons: [], noMenu: true }, global })
			expect(wrapper.findComponent({ name: 'FilePickerBreadcrumbs' }).props('showMenu')).toBe(false)
		})
	})
})
