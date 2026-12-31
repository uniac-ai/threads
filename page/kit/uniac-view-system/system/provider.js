import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useContext } from "react";
const ViewContext = createContext(null);
export function UiProvider({ views, children, }) {
    return _jsx(ViewContext.Provider, { value: views, children: children });
}
export function useView(def) {
    const set = useContext(ViewContext);
    if (!set) {
        throw new Error("@uniac/view-system components need a <UiProvider views={…}> above them.");
    }
    const view = set.views.get(def.name);
    if (!view) {
        throw new Error(`the active view set has no implementation for element "${def.name}"`);
    }
    return view;
}
