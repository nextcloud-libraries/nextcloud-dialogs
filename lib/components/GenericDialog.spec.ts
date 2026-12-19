/*!
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { shallowMount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GenericDialog from './GenericDialog.vue'

describe('GenericDialog', () => {
	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('does not register an unload listener on the window', () => {
		const addEventListener = vi.spyOn(window, 'addEventListener')

		const wrapper = shallowMount(GenericDialog, { props: { name: 'Title', text: 'Message' } })
		wrapper.unmount()

		const events = addEventListener.mock.calls.map(([type]) => type)
		expect(events).not.toContain('unload')
	})
})
