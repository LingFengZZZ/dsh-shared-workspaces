import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Load the real client factory. Only a read-only handle is exposed to this test; production
// registration is exercised separately below with a minimal DSH 0.3 service fixture.
const clientSource = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const marker = "    return {\n      inject: ['slots', 'locale', 'layout', 'configForms'],"
assert.ok(clientSource.includes(marker), 'client plugin return marker must exist')
const handles = [
  'DEFERRED_IMAGE_LIMIT', 'SHARED_IMAGE_SLOTS', 'isDeferredSharedImage',
  'DeferredSharedImages', 'SharedImageGallery',
].join(', ')
const instrumented = clientSource.replace(marker, `    globalThis.__sharedImages = { ${handles} }\n${marker}`)

const Fragment = Symbol('Fragment')
const hookRuntime = { current: null }
const fakeReact = {
  Fragment,
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(initial) { return hookRuntime.current.useState(initial) },
  useRef(value) { return hookRuntime.current.useRef(value) },
  useEffect(fn, deps) { return hookRuntime.current.useEffect(fn, deps) },
  useCallback(fn, deps) { return hookRuntime.current.useCallback(fn, deps) },
}
const sandbox = {
  console, performance, AbortController, URL, URLSearchParams, setTimeout, clearTimeout,
  crypto: globalThis.crypto,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  document: { visibilityState: 'visible', hidden: false, addEventListener() {}, removeEventListener() {} },
  navigator: { locks: undefined },
  location: { origin: 'http://localhost', href: 'http://localhost/' },
  fetch: async () => ({ ok: true, json: async () => ({ ok: true, data: { readMarks: [] } }) }),
}
sandbox.window = sandbox
sandbox.globalThis = sandbox
sandbox.setInterval = () => 1
sandbox.clearInterval = () => {}
sandbox.window.addEventListener = () => {}
sandbox.window.removeEventListener = () => {}
sandbox.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
let loaded
sandbox.window.__ModuleLoader__ = { load(definition) { loaded = definition } }
vm.runInNewContext(instrumented, sandbox, { filename: 'client.js' })

const fakeRequire = specifier => {
  if (specifier === 'react') return fakeReact
  if (specifier === '@deepseek-ai/dsh-client-ui-primitives') {
    return { Button: 'NativeButton', ImageLightbox: 'ImageLightbox', Input: 'Input', Modal: 'Modal', Switch: 'NativeSwitch' }
  }
  return {}
}
const plugin = loaded.factory(fakeRequire)
const parts = sandbox.__sharedImages
assert.ok(parts, 'client factory must expose its image components to the test')
const LIMIT = 6 * 1024 * 1024
const zh = {
  viewImage: '查看图片', viewImageShort: '查看', viewImageLoading: '载入中…', viewImageLoadingShort: '载入中',
  viewImageFailed: '图片加载失败，点击重试', viewImageFailedShort: '重试', viewImageRetry: '点击重试',
  viewImagePreview: '图片预览', viewImageClose: '关闭图片预览', viewImageAlt: '共享会话图片',
}
const t = key => zh[key]
const durable = (id, bytes = LIMIT + 1, extra = {}) => ({
  ...extra, attachment: { attachmentId: id, name: `${id}.png`, bytes, ...extra.attachment },
})
const preview = bytes => ({ previewUrl: `blob:${bytes}`, width: 4000, height: 3000, bytes })

function sameDeps(left, right) {
  return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => Object.is(item, right[index]))
}

function mount(type, initialProps) {
  const instance = {
    props: initialProps, cells: [], cursor: 0, dirty: false, unmounted: false,
    useState(initial) {
      const index = this.cursor++
      let cell = this.cells[index]
      if (!cell) {
        cell = { kind: 'state', value: typeof initial === 'function' ? initial() : initial }
        cell.set = next => {
          if (instance.unmounted) throw new Error('state changed after unmount')
          const value = typeof next === 'function' ? next(cell.value) : next
          if (!Object.is(value, cell.value)) { cell.value = value; instance.dirty = true }
        }
        this.cells[index] = cell
      }
      return [cell.value, cell.set]
    },
    useRef(value) {
      const index = this.cursor++
      return this.cells[index] ??= { current: value }
    },
    useEffect(fn, deps) {
      const index = this.cursor++
      const previous = this.cells[index]
      if (!previous || !sameDeps(previous.deps, deps)) {
        this.cells[index] = { kind: 'effect', fn, deps, pending: true, cleanup: previous?.cleanup }
      }
    },
    useCallback(fn, deps) {
      const index = this.cursor++
      const previous = this.cells[index]
      if (!previous || !sameDeps(previous.deps, deps)) this.cells[index] = { kind: 'callback', fn, deps }
      return this.cells[index].fn
    },
  }
  function renderNode(node) {
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (typeof node === 'string' || typeof node === 'number') return node
    if (Array.isArray(node)) return node.map(renderNode).flat(Infinity).filter(item => item !== null)
    if (node.type === Fragment) return renderNode(node.children)
    if (typeof node.type === 'function') return renderNode(node.type({ ...node.props, children: node.children }))
    return { type: node.type, props: node.props, children: renderNode(node.children) }
  }
  function render() {
    assert.equal(instance.unmounted, false, 'cannot render an unmounted component')
    instance.cursor = 0
    instance.dirty = false
    hookRuntime.current = instance
    let tree
    try {
      tree = typeof type === 'function' ? renderNode(type({ ...instance.props })) : renderNode(type)
      for (const cell of instance.cells) {
        if (cell?.pending) {
          cell.pending = false
          const cleanup = cell.fn()
          if (typeof cleanup === 'function') cell.cleanup = cleanup
        }
      }
    } finally {
      hookRuntime.current = null
    }
    return tree
  }
  render()
  return {
    render,
    dirty: () => instance.dirty,
    unmount() {
      instance.unmounted = true
      for (const cell of [...instance.cells].reverse()) if (typeof cell?.cleanup === 'function') cell.cleanup()
    },
  }
}

function hosts(tree, type) {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(item => hosts(item, type))
  return [...(tree.type === type ? [tree] : []), ...hosts(tree.children, type)]
}

function visibleText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(visibleText).join('')
  if (!node || typeof node !== 'object') return ''
  return (node.children ?? []).map(visibleText).join('')
}

function controlled() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

function loader() {
  const calls = []
  return {
    calls,
    loadImage(attachment) {
      const request = controlled()
      calls.push({ attachment, ...request })
      return request.promise
    },
  }
}

async function flush() {
  for (let index = 0; index < 5; index += 1) await Promise.resolve()
}

test('only durable originals strictly above 6 MiB are deferred', () => {
  assert.equal(parts.DEFERRED_IMAGE_LIMIT, 6 * 1024 * 1024)
  assert.equal(parts.isDeferredSharedImage(durable('below', LIMIT)), false)
  assert.equal(parts.isDeferredSharedImage(durable('over', LIMIT + 1)), true)
  assert.equal(parts.isDeferredSharedImage(preview(LIMIT * 3)), false)
  assert.equal(parts.isDeferredSharedImage({ attachment: { attachmentId: 'unknown' } }), false)
  assert.equal(parts.isDeferredSharedImage(durable('invalid', Number.NaN)), false)
})

test('ordinary and non-shared images stay with the native factory, with props unchanged', () => {
  for (const [shared, images] of [
    [false, [durable('local-big')]],
    [true, [durable('small', 512), preview(LIMIT * 2)]],
  ]) {
    const calls = []
    const loadImage = () => { throw new Error('native pass-through must not load anything') }
    const out = parts.DeferredSharedImages({
      shared, images, loadImage, align: 'end', compact: undefined, thumbnail: true, t,
      renderFactorySlot(name, props) { calls.push({ name, props }); return { type: 'official', props } },
    })
    assert.equal(out.type, 'official')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].name, 'conversation.images.content')
    assert.equal(calls[0].props.images, images)
    assert.equal(calls[0].props.loadImage, loadImage)
    assert.equal(calls[0].props.align, 'end')
    assert.equal(calls[0].props.thumbnail, true)
    assert.equal('compact' in calls[0].props, false)
  }
})

test('shared large image loads only after a click, opens natively, and reuses its URL', async () => {
  const image = durable('one', LIMIT + 1, { label: '主机截图' })
  const native = loader()
  let calls = 0
  const renderer = mount(parts.DeferredSharedImages, {
    shared: true, images: [image], loadImage: native.loadImage, align: 'end',
    compact: undefined, thumbnail: undefined, t,
    renderFactorySlot() { calls += 1; throw new Error('a shared large-only gallery must not reach the native loader') },
  })
  let tree = renderer.render()
  assert.equal(native.calls.length, 0)
  assert.equal(hosts(tree, 'ImageLightbox').length, 0)
  let button = hosts(tree, 'NativeButton')[0]
  assert.equal(button.props.disabled, false)
  assert.match(visibleText(button), /查看图片/)
  assert.match(visibleText(button), /6\.0 MiB/)
  assert.equal(button.props.style.minHeight, 36)
  assert.equal(calls, 0)

  button.props.onClick()
  tree = renderer.render()
  assert.equal(native.calls.length, 1)
  assert.equal(native.calls[0].attachment, image.attachment)
  button = hosts(tree, 'NativeButton')[0]
  assert.equal(button.props.disabled, true)
  assert.equal(button.props['aria-busy'], true)
  assert.match(visibleText(button), /载入中/)
  button.props.onClick()
  assert.equal(native.calls.length, 1, 'a second click while opening must not start another load')
  assert.equal(hosts(tree, 'ImageLightbox').length, 0)

  native.calls[0].resolve('blob:authorized-original')
  await flush()
  assert.equal(renderer.dirty(), true)
  tree = renderer.render()
  let lightbox = hosts(tree, 'ImageLightbox')[0]
  assert.equal(lightbox.props.src, 'blob:authorized-original')
  assert.equal(lightbox.props.alt, '主机截图')
  assert.equal(JSON.stringify(lightbox.props.labels), JSON.stringify({ dialog: '图片预览', close: '关闭图片预览' }))
  lightbox.props.onClose()
  tree = renderer.render()
  assert.equal(hosts(tree, 'ImageLightbox').length, 0)
  button = hosts(tree, 'NativeButton')[0]
  assert.equal(button.props.disabled, false)
  button.props.onClick()
  tree = renderer.render()
  lightbox = hosts(tree, 'ImageLightbox')[0]
  assert.equal(lightbox.props.src, 'blob:authorized-original')
  assert.equal(native.calls.length, 1, 'reopening uses the URL already loaded for this image')
  renderer.unmount()
})

test('a failed load can be retried and a pending load is ignored after leaving the view', async () => {
  const image = durable('retry', LIMIT + 5)
  const native = loader()
  const props = {
    shared: true, images: [image], loadImage: native.loadImage, align: 'start',
    compact: true, thumbnail: undefined, t, renderFactorySlot() { throw new Error('unexpected native call') },
  }
  const renderer = mount(parts.DeferredSharedImages, props)
  let tree = renderer.render()
  assert.equal(hosts(tree, 'NativeButton')[0].props.style.width, 64)
  hosts(tree, 'NativeButton')[0].props.onClick()
  tree = renderer.render()
  assert.match(visibleText(hosts(tree, 'NativeButton')[0]), /载入中/)
  const failure = new Error('offline')
  native.calls[0].reject(failure)
  await flush()
  tree = renderer.render()
  const button = hosts(tree, 'NativeButton')[0]
  assert.equal(button.props.disabled, false)
  assert.equal(button.props.title, '图片加载失败，点击重试')
  assert.match(visibleText(button), /点击重试/)
  assert.equal(button.props.style.color, 'var(--dsw-alias-state-error-primary)')
  assert.equal(hosts(tree, 'ImageLightbox').length, 0)

  button.props.onClick()
  tree = renderer.render()
  assert.equal(native.calls.length, 2)
  assert.equal(native.calls[1].attachment, image.attachment)
  renderer.unmount()
  native.calls[1].resolve('blob:too-late')
  await flush()
  assert.equal(renderer.dirty(), false, 'a resolved request must not update an unmounted image')
})

test('mixed shared gallery keeps native runs and sizes large images as tiles or thumbnails', async () => {
  const native = loader()
  const first = preview(LIMIT * 2)
  const small = durable('small', 1234)
  const big = durable('big')
  const tail = durable('tail', 4321)
  const calls = []
  const render = thumbnail => mount(parts.DeferredSharedImages, {
    shared: true, images: [first, small, big, tail], loadImage: native.loadImage,
    align: 'end', compact: undefined, thumbnail, t,
    renderFactorySlot(name, props) {
      calls.push({ name, props })
      return { type: 'official-gallery', props }
    },
  })

  const tiles = render(undefined)
  calls.length = 0
  let tree = tiles.render()
  assert.equal(calls.length, 2)
  assert.equal(calls[0].props.images.length, 2)
  assert.equal(calls[0].props.images[0], first)
  assert.equal(calls[0].props.images[1], small)
  assert.equal(calls[1].props.images.length, 1)
  assert.equal(calls[1].props.images[0], tail)
  assert.equal(calls[0].name, 'conversation.images.content')
  assert.equal(calls[0].props.compact, true)
  const style = tree.props.style
  assert.equal(style.display, 'flex')
  assert.equal(style.flexWrap, 'wrap')
  assert.equal(style.justifyContent, 'flex-end')
  assert.equal(style.alignSelf, 'flex-end')
  assert.equal(hosts(tree, 'NativeButton').length, 1)
  assert.equal(hosts(tree, 'NativeButton')[0].props.style.width, 64)
  assert.equal(native.calls.length, 0)
  tiles.unmount()

  calls.length = 0
  const thumbs = render(true)
  calls.length = 0
  tree = thumbs.render()
  assert.equal(calls[0].props.thumbnail, true)
  assert.equal(calls[0].props.compact, true)
  const thumb = hosts(tree, 'NativeButton')[0]
  assert.equal(thumb.props.style.width, 48)
  assert.match(visibleText(thumb), /查看/)
  assert.doesNotMatch(visibleText(thumb), /MiB/)
  assert.equal(native.calls.length, 0)
  thumbs.unmount()
})

test('DSH 0.3 registration wraps all four native image slots below the official gallery', () => {
  const registrations = new Map()
  const nativeSettingsForm = { native: true }
  const settingsNamespaces = []
  const ctx = {
    locale: { bind: () => key => key, register: () => () => {}, subscribe: () => () => {}, resolveText: value => value },
    effect(callback) { return callback() },
    get() { return undefined },
    inject(_deps, callback) { return callback(ctx) },
    slots: {
      inject(_name, callback) { callback(); return () => {} },
      register(spec, component) { registrations.set(spec.name, { spec, component }); return () => {} },
    },
    layout: { selectPanel() {}, beginNavigation() { return new AbortController().signal } },
    configForms: {
      get(namespace) {
        settingsNamespaces.push(namespace)
        return nativeSettingsForm
      },
    },
  }
  plugin.apply(ctx)
  assert.deepEqual(settingsNamespaces, ['dsh-shared-workspaces'])
  const settingsEntry = registrations.get('settings.section')
  assert.ok(settingsEntry, 'native settings.section registration must be mounted')
  assert.equal(settingsEntry.spec.id, 'dsh-shared-workspaces:settings')
  assert.equal(settingsEntry.spec.order, 30)
  assert.equal(settingsEntry.spec.label(), 'settingsTitle')
  assert.equal(settingsEntry.component({}).props.form, nativeSettingsForm)
  for (const name of parts.SHARED_IMAGE_SLOTS) {
    const entry = registrations.get(name)
    assert.ok(entry, `missing registration: ${name}`)
    assert.equal(entry.spec.priority, 50)
    const element = entry.component({ sessionId: 'local-session', images: [durable('local')], loadImage: () => null, renderFactorySlot: () => null })
    assert.equal(element.props.shared, false)
  }
  assert.equal(registrations.size >= parts.SHARED_IMAGE_SLOTS.length, true)
})
