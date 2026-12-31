// Stash exposes React and a few libraries via the global PluginApi object.
// Re-export them (with light typings) so the rest of the code can import them normally.
declare const PluginApi: any;

export const React = PluginApi.React;
export const h: (...args: any[]) => any = React.createElement;
export const Fragment: any = React.Fragment;

type SetState<T> = (v: T | ((prev: T) => T)) => void;
type Ref<T> = { current: T };

export const useState: <T>(init: T | (() => T)) => [T, SetState<T>] = React.useState;
export const useEffect: (fn: () => void | (() => void), deps?: any[]) => void = React.useEffect;
export const useRef: { <T>(init: T): Ref<T>; <T>(init: null): Ref<T | null> } = React.useRef;
export const useMemo: <T>(fn: () => T, deps: any[]) => T = React.useMemo;
export const useCallback: <T extends (...args: any[]) => any>(fn: T, deps: any[]) => T = React.useCallback;
export const lib = PluginApi.libraries ?? {};
