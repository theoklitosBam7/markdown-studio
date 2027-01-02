import { type ComponentMountingOptions, mount } from '@vue/test-utils'
import type { RenderResult } from 'mermaid'
import type { Component } from 'vue'

interface Unmountable {
  unmount: () => void
}

const mountedWrappers: Unmountable[] = []
const vueWarnings: string[] = []

interface PointerOptions {
  button?: number
  clientX: number
  clientY?: number
  isPrimary?: boolean
  pointerId: number
}

export function captureVueWarning(...args: Parameters<typeof console.warn>): void {
  if (typeof args[0] !== 'string' || !args[0].startsWith('[Vue warn]')) return
  vueWarnings.push(args.map(String).join(' '))
}

export function createDiagramResult(svg: string): RenderResult {
  return { diagramType: 'flowchart', height: 60, svg, warnings: [], width: 120 }
}

export function dispatchPointer(element: EventTarget, type: string, options: PointerOptions): void {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, {
    button: options.button ?? 0,
    clientX: options.clientX,
    clientY: options.clientY ?? 0,
    isPrimary: options.isPrimary ?? true,
    pointerId: options.pointerId,
  })
  element.dispatchEvent(event)
}

export function mountTracked<T extends Component>(
  component: T,
  options?: ComponentMountingOptions<T>,
): ReturnType<typeof mount<T, T>> {
  return trackMountedWrapper(mount(component, options))
}

export function restoreProperty(
  target: object,
  property: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) {
    Object.defineProperty(target, property, descriptor)
    return
  }

  Reflect.deleteProperty(target, property)
}

export function stubShowModal(): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  return () => restoreProperty(HTMLDialogElement.prototype, 'showModal', original)
}

export function takeVueWarnings(): string[] {
  return vueWarnings.splice(0)
}

export function trackMountedWrapper<T extends Unmountable>(wrapper: T): T {
  mountedWrappers.push(wrapper)
  return wrapper
}

export function unmountTrackedWrappers(): void {
  for (const wrapper of mountedWrappers.splice(0)) wrapper.unmount()
}
