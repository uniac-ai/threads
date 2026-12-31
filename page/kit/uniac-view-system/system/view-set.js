export function implement(def, view) {
    return { def, view };
}
export function createViewSet(implementations) {
    const map = new Map();
    for (const { def, view } of implementations) {
        if (map.has(def.name)) {
            throw new Error(`view set implements element "${def.name}" twice`);
        }
        map.set(def.name, view);
    }
    return { views: map };
}
export function extendViewSet(base, implementations) {
    const map = new Map(base.views);
    for (const { def, view } of implementations) {
        map.set(def.name, view);
    }
    return { views: map };
}
