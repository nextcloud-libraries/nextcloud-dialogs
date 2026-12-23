/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import type { IFilePickerButtonFactory } from './components/types.ts'

import { Folder, Permission } from '@nextcloud/files'
import { expect, test } from 'vitest'
import { FilePickerType, getFilePickerBuilder } from './filepicker-builder.ts'

function labels(type: FilePickerType, name: string): string[] {
	const picker = getFilePickerBuilder('Pick')
		.setType(type)
		.build() as unknown as { buttons: IFilePickerButtonFactory }
	const folder = new Folder({
		owner: 'alice',
		mtime: new Date(),
		mime: 'httpd/unix-directory',
		source: 'https://example.com/remote.php/dav/alice/folder',
		root: '/',
		permissions: Permission.ALL,
		displayname: name,
	})
	return picker.buttons([folder], '/folder', 'files').map((button) => button.label)
}

test.each([
	'Tom\'s files & notes',
	'Q1 < Q2 & Q3',
	'<img src=x> $& {target}',
])('legacy picker buttons show the file name %s as plain text', (name) => {
	expect(labels(FilePickerType.Choose, name)).toEqual([`Choose ${name}`])
	expect(labels(FilePickerType.Copy, name)).toEqual([`Copy to ${name}`])
	expect(labels(FilePickerType.Move, name)).toEqual([`Move to ${name}`])
})
