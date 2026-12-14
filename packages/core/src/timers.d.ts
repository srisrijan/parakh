// Timers exist in every JS runtime Parakh targets (browser, Node, React Native, Hermes)
// but belong to none of the ES lib files. Declared here instead of pulling in DOM or Node types,
// which would let real platform globals type-check inside packages/core.
declare function setTimeout(handler: () => void, ms?: number): unknown;
declare function clearTimeout(id: unknown): void;
