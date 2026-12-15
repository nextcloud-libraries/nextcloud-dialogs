/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { ConflictInput } from '../../conflict-picker.ts'

import { File as NcFile } from '@nextcloud/files'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConflictPickerCard from './ConflictPickerCard.vue'
import ConflictPickerEntry from './ConflictPickerEntry.vue'

const existing = new NcFile({
	owner: 'alice',
	mtime: new Date('2026-01-01T00:00:00Z'),
	mime: 'image/jpeg',
	size: 1024,
	source: 'https://example.com/remote.php/dav/files/alice/photo.jpg',
	root: '/files/alice',
	attributes: { 'has-preview': true },
})

/**
 * Mount the entry and return the props of the existing and incoming card.
 *
 * @param incoming - The incoming conflict input
 */
async function mountEntry(incoming: ConflictInput) {
	const wrapper = shallowMount(ConflictPickerEntry, {
		props: {
			existing,
			incoming,
			isSingle: true,
			existingSelected: false,
			incomingSelected: false,
		},
	})
	await flushPromises()

	const [existingCard, incomingCard] = wrapper.findAllComponents(ConflictPickerCard)
	return { wrapper, existingCard: existingCard!, incomingCard: incomingCard! }
}

describe('ConflictPickerEntry', () => {
	beforeEach(() => {
		vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:preview')
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
	})

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('shows the details of the existing node on mount', async () => {
		const { existingCard } = await mountEntry(new File(['a'], 'photo.jpg', { type: 'image/jpeg' }))

		expect(existingCard.props('mtime')).toEqual(new Date('2026-01-01T00:00:00Z'))
		expect(existingCard.props('size')).toBe(1024)
		expect(existingCard.props('preview')).toContain('/core/preview')
	})

	it('shows the details of an incoming local file on mount', async () => {
		const file = new File(['incoming'], 'photo.jpg', { type: 'image/jpeg', lastModified: Date.parse('2026-02-01T00:00:00Z') })
		const { incomingCard } = await mountEntry(file)

		expect(incomingCard.props('mtime')).toEqual(new Date('2026-02-01T00:00:00Z'))
		expect(incomingCard.props('size')).toBe(8)
		expect(incomingCard.props('preview')).toBe('blob:preview')
		expect(URL.createObjectURL).toHaveBeenCalledExactlyOnceWith(file)
	})

	it('does not create a preview for local files that are no images', async () => {
		const { incomingCard } = await mountEntry(new File(['text'], 'notes.txt', { type: 'text/plain' }))

		expect(incomingCard.props('preview')).toBeUndefined()
		expect(URL.createObjectURL).not.toHaveBeenCalled()
	})

	it('revokes the preview of a local file when the incoming file changes', async () => {
		const { wrapper } = await mountEntry(new File(['a'], 'photo.jpg', { type: 'image/jpeg' }))

		await wrapper.setProps({ incoming: new File(['b'], 'other.jpg', { type: 'image/jpeg' }) })
		await flushPromises()

		expect(URL.createObjectURL).toHaveBeenCalledTimes(2)
		expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview')
	})

	it('revokes the preview of a local file on unmount', async () => {
		const { wrapper } = await mountEntry(new File(['a'], 'photo.jpg', { type: 'image/jpeg' }))

		wrapper.unmount()

		expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview')
	})

	describe('file system entries', () => {
		class FileSystemEntry {
			constructor(public isDirectory: boolean) {}
		}

		class FileSystemFileEntry extends FileSystemEntry {
			constructor(public file: (resolve: (file: File) => void) => void) {
				super(false)
			}
		}

		beforeEach(() => {
			vi.stubGlobal('FileSystemEntry', FileSystemEntry)
			vi.stubGlobal('FileSystemFileEntry', FileSystemFileEntry)
		})

		afterEach(() => {
			vi.unstubAllGlobals()
		})

		it('clears the details when the incoming file changes to a directory', async () => {
			const { wrapper, incomingCard } = await mountEntry(new File(['a'], 'photo.jpg', { type: 'image/jpeg' }))

			await wrapper.setProps({ incoming: new FileSystemEntry(true) as unknown as ConflictInput })
			await flushPromises()

			expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview')
			expect(incomingCard.props('preview')).toBeUndefined()
			expect(incomingCard.props('size')).toBeUndefined()
			expect(incomingCard.props('mtime')).toBeUndefined()
		})

		it('ignores a file entry that resolves after the incoming file changed', async () => {
			const outdatedFile = new File(['outdated'], 'outdated.jpg', { type: 'image/jpeg' })
			let resolveOutdated!: () => void
			const entry = new FileSystemFileEntry((resolve) => {
				resolveOutdated = () => resolve(outdatedFile)
			})
			const { wrapper, incomingCard } = await mountEntry(entry as unknown as ConflictInput)

			const file = new File(['new'], 'new.jpg', { type: 'image/jpeg' })
			await wrapper.setProps({ incoming: file })
			resolveOutdated()
			await flushPromises()

			expect(URL.createObjectURL).toHaveBeenCalledExactlyOnceWith(file)
			expect(incomingCard.props('size')).toBe(3)
		})
	})
})
